const fs = require('fs')
const path = require('path')
const yaml = require('js-yaml')
const LLMClient = require('../llm/client')
const CodeAnalyzer = require('./code_analyzer')
const SecondPassLoader = require('./second_pass_loader')
const SecondPassAnalyzer = require('./second_pass_analyzer')
const { updateReadmeWithSummary } = require('./readme_summarizer')
const { analyzeDependencies } = require('./dependency_analyzer')
const FileCache = require('./file_cache')
const CodePreprocessor = require('./code_preprocessor')
const PromptTemplates = require('./prompt_templates')
const QualityEvaluator = require('./quality_evaluator')
const HealthAnalyzer = require('./health_analyzer')
const ProgressReporter = require('../utils/progress_reporter')

// MiniMax M2.5: 输入输出总限制 204800 tokens，预留输出 8K + system 2K
const MAX_CONTEXT_TOKENS = 195000
const TOKENS_PER_CHAR = 0.25
const MAX_CHARS = Math.floor(MAX_CONTEXT_TOKENS * TOKENS_PER_CHAR)
const SYSTEM_PROMPT_RESERVE = 2000

/**
 * 错误日志记录工具
 */
class ErrorLogger {
  constructor(logDir = './logs') {
    this.logDir = logDir
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true })
    }
  }

  logError(error, context = {}) {
    const timestamp = new Date().toISOString()
    const logEntry = {
      timestamp,
      error: {
        message: error.message,
        stack: error.stack,
        code: error.code
      },
      context
    }
    
    const logFile = path.join(this.logDir, `errors-${new Date().toISOString().split('T')[0]}.log`)
    const logLine = JSON.stringify(logEntry) + '\n'
    
    try {
      fs.appendFileSync(logFile, logLine, 'utf8')
    } catch (e) {
      console.error('Failed to write error log:', e.message)
    }
    
    // Also log to console for immediate visibility
    console.error(`[Error ${timestamp}] ${error.message}`, context)
  }
}

// Initialize global error logger
const errorLogger = new ErrorLogger()

/**
 * PromisePool - 并发控制工具类
 * 限制同时执行的异步任务数量，支持超时机制
 */
class PromisePool {
  constructor(maxConcurrent, timeout = 1200000) {  // 增加默认超时到20分钟
    this.maxConcurrent = maxConcurrent
    this.timeout = timeout
    this.running = 0
    this.queue = []
    this.results = []
  }

  add(fn) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Task timeout after ${this.timeout}ms`))
      }, this.timeout)

      this.queue.push({ 
        fn: async () => {
          // Only clear timeout when task actually starts executing
          clearTimeout(timeoutId)
          return await fn()
        }, 
        resolve, 
        reject 
      })
      this.run()
    })
  }

  run() {
    while (this.running < this.maxConcurrent && this.queue.length > 0) {
      this.running++
      const { fn, resolve, reject } = this.queue.shift()
      fn()
        .then(result => {
          this.results.push(result)
          resolve(result)
        })
        .catch(error => reject(error))
        .finally(() => {
          this.running--
          this.run()
        })
    }
  }

  waitForAll() {
    return new Promise(resolve => {
      const check = () => {
        if (this.running === 0 && this.queue.length === 0) {
          resolve(this.results)
        } else {
          setTimeout(check, 50)
        }
      }
      check()
    })
  }
}

class RepoAgent {
  constructor(options = {}) {
    this.llm = new LLMClient(options.llm || {})
    this.analyzer = new CodeAnalyzer(options.analyzer || {})
    this.outputDir = options.outputDir || './output/repo-docs'
    this.maxFilesPerBatch = options.maxFilesPerBatch || 10
    this.concurrent = options.concurrent || 2
    this.batch = options.batch || {}
    this.outputFormat = options.analyzer?.outputFormat || options.outputFormat || 'md'
    this.splitReport = options.analyzer?.splitReport ?? options.splitReport ?? 'section'
    this.secondPass = options.secondPass || options.analyzer?.secondPass || {}
    this.progress = new ProgressReporter(options.progress || {})

    // ============================================================
    // 报告生成配置
    // ============================================================
    // 控制分析报告中各部分的生成，设置为 false 可节省 token 和时间
    //
    // 配置项说明：
    // | 配置项 | 报告文件 | 节省Token | 节省时间 |
    // |--------|----------|----------|----------|
    // | businessIndex | 02-business-index.md | ~1000 | ~3s |
    // | healthAnalysis | 08-health-analysis.md | ~2000 | ~5s |
    // | dependencies | 06-dependencies.md | ~500 | ~2s |
    // | flowAnalysis | 03-flow-analysis.md | ~10000 | ~30s |
    // | riskAnalysis | 04-risk-analysis.md | ~10000 | ~30s |
    // | optimization | 05-optimization.md | ~10000 | ~30s |
    // | fastMode | 关闭上述4个 | ~30000 | ~90s |
    //
    // 快速模式 (fastMode) 会一键关闭：
    // - flowAnalysis (流程分析)
    // - riskAnalysis (风险分析)
    // - optimization (优化建议)
    // - healthAnalysis (健康度分析)
    // ============================================================
    const defaultReports = {
      flowAnalysis: true,       // 跨文件流程分析 (二轮)
      riskAnalysis: false,       // 风险点与异常处理 (二轮)
      optimization: false,        // 优化与重构建议 (二轮)
      dependencies: true,       // 依赖关系图 (首轮)
      healthAnalysis: false,     // 代码健康度 (首轮)
      businessIndex: true,      // 业务-代码索引 (首轮)
      fastMode: false           // 快速模式开关
    }
    // 合并用户配置与默认值
    this.reports = { ...defaultReports, ...options.reports }

    // 快速模式：只生成核心报告，跳过耗时的二轮分析和健康报告
    if (this.reports.fastMode) {
      this.reports.flowAnalysis = false
      this.reports.riskAnalysis = false
      this.reports.optimization = false
      this.reports.healthAnalysis = false
      this.secondPass.enabled = false  // 彻底禁用二轮分析
    }
  }
  
  async analyze(repoPath, repoName, options = {}) {
    const reportDir = path.join(this.outputDir, repoName)
    const force = options.force === true
    const incremental = options.incremental === true
    const skipHours = this.batch?.skipRecentHours ?? 0
    if (!incremental && !force && skipHours > 0 && this._wasRecentlyAnalyzed(reportDir, skipHours)) {
      console.log(`\n⏭️ 跳过 ${repoName}（${skipHours}h 内已分析，使用 --force 强制重跑）`)
      return null
    }
    if (incremental) {
      return this._analyzeIncremental(repoPath, repoName, reportDir, options)
    }
    const analyzeStart = Date.now()
    this.progress.startRepo(repoName, 0)

    // 初始化文件缓存
    const fileCache = new FileCache()
    const codePreprocessor = new CodePreprocessor({
      maxTokens: this.analyzer?.maxFileTokens || 6000,
      keepComments: false
    })

    // 1. 基础分析
    this.progress.step('📊 分析代码结构...')
    const analysis = this.analyzer.analyze(repoPath)
    this.progress.startRepo(repoName, analysis.totalFiles)

    // 2. 获取 package.json
    const pkg = this.getPackageInfo(repoPath)

    // 3. 读取 README
    const readme = this.getReadme(repoPath)

    // 4. 生成概述
    this.progress.startLLMCall('生成项目概述')
    const overviewStart = Date.now()
    const overview = await this.generateOverview(repoName, pkg, readme, analysis)
    this.progress.finishLLMCall('项目概述生成', Date.now() - overviewStart)

    // 5. 分析核心模块（使用项目概览作为上下文）
    this.progress.step('🔍 分析核心模块...')
    const modulesStart = Date.now()
    const modules = await this.analyzeModules(repoPath, analysis, pkg, overview, fileCache, codePreprocessor)
    const durationModules = Date.now() - modulesStart

    // 6. 分析 API
    this.progress.step('🌐 分析 API...')
    const apis = this.analyzer.detectAPIs(repoPath)
    const apiDetails = (typeof this.analyzer.detectAPIsDetailed === 'function')
      ? this.analyzer.detectAPIsDetailed(repoPath) : []

    // 7. 依赖关系图
    this.progress.step('📦 分析依赖关系...')
    const { mermaid: depsMermaid } = analyzeDependencies(repoPath, { maxNodes: 50 })

    // ============================================================
    // 报告生成控制逻辑
    // ============================================================
    // 配置项 this.reports 控制生成哪些报告：
    // - businessIndex: 业务-代码索引 (02-business-index.md)
    // - healthAnalysis: 代码健康度 (08-health-analysis.md)
    // - dependencies: 依赖关系图 (06-dependencies.md)
    // - flowAnalysis: 跨文件流程分析 (03-flow-analysis.md) - 二轮
    // - riskAnalysis: 风险点与异常处理 (04-risk-analysis.md) - 二轮
    // - optimization: 优化与重构建议 (05-optimization.md) - 二轮
    // - fastMode: 快速模式，一键关闭二轮分析和健康报告
    // ============================================================

    // 8. 构建业务索引（业务概念 → 代码位置）
    // 控制: reports.businessIndex
    let businessIndex = null
    if (this.reports.businessIndex) {
      this.progress.step('📋 构建业务索引...')
      businessIndex = this.buildBusinessIndex(modules)
    } else {
      // 即使不生成报告，也需要构建索引用于内部处理
      businessIndex = this.buildBusinessIndex(modules)
    }

    // 9. 代码健康度分析
    // 控制: reports.healthAnalysis
    // 跳过可节省: ~2000 tokens, ~5-10秒
    let healthAnalysis = null
    if (this.reports.healthAnalysis) {
      this.progress.step('🏥 分析代码健康度...')
      const healthAnalyzer = new HealthAnalyzer()
      healthAnalysis = healthAnalyzer.analyze(repoPath, { modules })
    }

    // 10. 生成完整报告对象（内存中）
    const report = {
      repoName,
      package: pkg,
      overview,
      stats: analysis.stats,
      modules,
      businessIndex,
      healthAnalysis,
      apis,
      apiDetails,
      dependencies: { mermaid: depsMermaid },
      analyzedAt: new Date().toISOString(),
      meta: {
        duration: { overview: Date.now() - overviewStart, modules: durationModules },
        status: { firstPass: 'ok' }
      }
    }

    // 11. 保存报告到磁盘
    // 根据配置选择性生成各个报告文件
    this.progress.step('💾 保存报告...')
    await this.saveReport(repoName, report)

    // 12. 二轮分析（流程分析、风险分析、优化建议）
    // 控制: reports.flowAnalysis, reports.riskAnalysis, reports.optimization
    // 跳过可节省: ~10000-20000 tokens, ~30-60秒/维度
    let secondPassResult = null
    const enabledDimensions = []

    // 检查哪些维度被启用
    if (this.secondPass?.enabled && this.secondPass?.autoRun) {
      if (this.reports.flowAnalysis) enabledDimensions.push('flow')
      if (this.reports.riskAnalysis) enabledDimensions.push('risk')
      if (this.reports.optimization) enabledDimensions.push('optimization')

      // 只有启用维度 > 0 时才执行二轮分析
      if (enabledDimensions.length > 0) {
        try {
          this.progress.step(`📋 执行二轮分析 (${enabledDimensions.join(', ')})...`)
          // 临时修改配置，只分析启用的维度
          const originalDimensions = this.secondPass.dimensions
          this.secondPass.dimensions = enabledDimensions

          const secondPassStart = Date.now()
          secondPassResult = await this.runSecondPass(reportDir, repoName)
          report.meta.duration.secondPass = Date.now() - secondPassStart
          report.meta.status.secondPass = this._buildSecondPassStatus(secondPassResult)

          // 恢复原始配置
          this.secondPass.dimensions = originalDimensions
        } catch (e) {
          this.progress.warn(`二轮分析失败: ${e.message}`)
          report.meta.status.secondPass = { error: e.message }
        }
      }
      // 如果 enabledDimensions.length === 0，说明所有维度都被禁用，直接跳过
    }
    report.meta.duration.total = Date.now() - analyzeStart
    this._saveMeta(reportDir, report.meta)

    this._writeLastAnalyzed(reportDir)
    const stats = this.progress.getStats()
    this.progress.success(`分析完成 (耗时: ${this.progress.formatTime(report.meta.duration.total)})`)
    return report
  }

  _wasRecentlyAnalyzed(reportDir, skipHours) {
    const markerPath = path.join(reportDir, '.last-analyzed')
    if (!fs.existsSync(markerPath)) return false
    try {
      const ts = fs.readFileSync(markerPath, 'utf8').trim()
      const last = new Date(ts).getTime()
      const cutoff = Date.now() - skipHours * 60 * 60 * 1000
      return last > cutoff
    } catch {
      return false
    }
  }

  _writeLastAnalyzed(reportDir) {
    const markerPath = path.join(reportDir, '.last-analyzed')
    try {
      fs.writeFileSync(markerPath, new Date().toISOString(), 'utf8')
    } catch (error) {
      // Log error but don't throw - this is non-critical
      errorLogger.logError(error, {
        operation: '_writeLastAnalyzed',
        reportDir,
        markerPath
      })
    }
  }

  _buildSecondPassStatus(result) {
    if (!result) return null
    const dims = this.secondPass?.dimensions || ['flow', 'risk', 'optimization']
    const failed = new Set(result.failed || [])
    const status = {}
    for (const d of dims) {
      status[d] = failed.has(d) ? 'fail' : 'ok'
    }
    return status
  }

  _saveMeta(reportDir, meta) {
    const metaPath = path.join(reportDir, 'meta.json')
    try {
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8')
    } catch (error) {
      errorLogger.logError(error, {
        operation: '_saveMeta',
        reportDir,
        metaPath
      })
    }
    const jsonPath = path.join(reportDir, 'analysis.json')
    if (fs.existsSync(jsonPath)) {
      try {
        const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
        report.meta = meta
        fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8')
      } catch (error) {
        errorLogger.logError(error, {
          operation: '_saveMeta_updateAnalysis',
          reportDir,
          jsonPath
        })
      }
    }
  }

  _getChangedFiles(repoPath, reportDir) {
    const base = path.resolve(repoPath)
    const lastPath = path.join(reportDir, '.last-analyzed')
    if (!fs.existsSync(lastPath)) return null
    let changed = []
    try {
      const lastTs = fs.readFileSync(lastPath, 'utf8').trim()
      const last = new Date(lastTs).getTime()
      const scan = (dir) => {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const e of entries) {
          if (e.name.startsWith('.') || ['node_modules', '.git', 'dist', 'build'].includes(e.name)) continue
          const full = path.join(dir, e.name)
          if (e.isDirectory()) {
            scan(full)
          } else {
            const ext = path.extname(e.name).toLowerCase()
            if (['.js', '.jsx', '.ts', '.tsx', '.vue'].includes(ext)) {
              const stat = fs.statSync(full)
              if (stat.mtimeMs > last) {
                changed.push(path.relative(base, full))
              }
            }
          }
        }
      }
      scan(base)
    } catch {
      return null
    }
    return changed
  }

  async _analyzeIncremental(repoPath, repoName, reportDir, options) {
    const jsonPath = path.join(reportDir, 'analysis.json')
    if (!fs.existsSync(jsonPath)) {
      console.log(`  ⚠️ 增量分析: 无已有报告，执行全量分析`)
      return this.analyze(repoPath, repoName, { ...options, incremental: false })
    }
    const changed = this._getChangedFiles(repoPath, reportDir)
    if (!changed || changed.length === 0) {
      console.log(`\n⏭️ 增量分析: 无变更文件，跳过`)
      return null
    }
    console.log(`\n🔄 增量分析: ${repoName} 共 ${changed.length} 个变更文件`)
    const analyzeStart = Date.now()
    let report
    try {
      report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
    } catch {
      console.log(`  ⚠️ 增量分析: 无已有报告，执行全量分析`)
      return this.analyze(repoPath, repoName, { ...options, incremental: false })
    }
    const fullAnalysis = this.analyzer.analyze(repoPath)
    const changedFileObjs = fullAnalysis.files.filter(f => changed.includes(f.path))
    if (changedFileObjs.length === 0) {
      console.log(`  ⏭️ 无代码文件变更`)
      return null
    }
    const pkg = this.getPackageInfo(repoPath)
    const chunks = this.buildChunks(changedFileObjs, repoPath)
    const results = []
    for (const chunk of chunks) {
      const analysisResult = await this.analyzeFileChunk(repoPath, chunk, pkg)
      results.push(...analysisResult)
    }
    const newModules = this.mergeModuleResults(results)
    const moduleMap = new Map(report.modules.map(m => [m.path, m]))
    for (const m of newModules) {
      moduleMap.set(m.path, m)
    }
    report.modules = Array.from(moduleMap.values())
    report.businessIndex = this.buildBusinessIndex(report.modules)
    report.analyzedAt = new Date().toISOString()
    report.apis = this.analyzer.detectAPIs(repoPath)
    report.apiDetails = (typeof this.analyzer.detectAPIsDetailed === 'function')
      ? this.analyzer.detectAPIsDetailed(repoPath) : []
    const { mermaid: depsMermaid } = analyzeDependencies(repoPath, { maxNodes: 50 })
    report.dependencies = { mermaid: depsMermaid }
    report.meta = report.meta || {}
    report.meta.duration = report.meta.duration || {}
    report.meta.duration.incremental = Date.now() - analyzeStart
    report.meta.status = report.meta.status || { firstPass: 'ok' }
    await this.saveReport(repoName, report)
    if (this.secondPass?.enabled && this.secondPass?.autoRun) {
      try {
        const secondPassStart = Date.now()
        const secondPassResult = await this.runSecondPass(reportDir, repoName)
        report.meta.duration.secondPass = Date.now() - secondPassStart
        report.meta.status.secondPass = this._buildSecondPassStatus(secondPassResult)
      } catch (e) {
        console.log(`  ⚠️ 二轮分析失败: ${e.message}`)
      }
    }
    report.meta.duration.total = Date.now() - analyzeStart
    this._saveMeta(reportDir, report.meta)
    this._writeLastAnalyzed(reportDir)
    console.log(`  ✅ 增量分析完成`)
    return report
  }
  
  getPackageInfo(repoPath) {
    const pkgPath = path.join(repoPath, 'package.json')
    try {
      const content = fs.readFileSync(pkgPath, 'utf8')
      const pkg = JSON.parse(content)
      return {
        name: pkg.name,
        version: pkg.version,
        description: pkg.description,
        scripts: pkg.scripts || {},
        dependencies: pkg.dependencies || {},
        devDependencies: pkg.devDependencies || {}
      }
    } catch {
      return null
    }
  }
  
  getReadme(repoPath) {
    const names = ['README.md', 'readme.md', 'Readme.md']
    for (const name of names) {
      const readmePath = path.join(repoPath, name)
      if (fs.existsSync(readmePath)) {
        const content = fs.readFileSync(readmePath, 'utf8')
        return content.slice(0, 5000)
      }
    }
    return null
  }
  
  async generateOverview(repoName, pkg, readme, analysis) {
    const systemPrompt = `你是一个专业的代码架构师，擅长分析项目结构并生成清晰的文档。
请基于提供的项目信息，生成项目的概述说明，包括：
1. 项目类型和用途
2. 技术栈
3. 核心功能
4. 目录结构说明

请用简洁的中文回复，包含具体的分析结论。`
    
    const userMsg = `
项目名称: ${repoName}
${pkg ? `
包名: ${pkg.name}
版本: ${pkg.version}
描述: ${pkg.description || '无'}
主要依赖: ${Object.keys(pkg.dependencies || {}).slice(0, 10).join(', ')}
` : ''}
代码统计:
- 总文件数: ${analysis.totalFiles}
- 总行数: ${analysis.stats.totalLines}
- 语言分布: ${JSON.stringify(analysis.stats.byLanguage)}

README 摘要:
${readme || '无'}

请生成项目概述。`
    
    try {
      return await this.llm.chatWithSystem(systemPrompt, userMsg, { max_tokens: 2000 })
    } catch (e) {
      return `项目分析失败: ${e.message}`
    }
  }
  
  async analyzeModules(repoPath, analysis, pkg, projectOverview, fileCache, codePreprocessor) {
    const files = analysis.files

    const maxConcurrent = this.llm?.maxConcurrentAnalysis || 3
    const timeout = 1200000 // 增加超时到20分钟，确保复杂的大型项目有足够时间分析
    const pool = new PromisePool(maxConcurrent, timeout)
    const results = []
    let completedCount = 0

    for (const file of files) {
      pool.add(async () => {
        const result = await this.analyzeFileWithContext(repoPath, file, pkg, projectOverview, fileCache, codePreprocessor)
        completedCount++
        this.progress.updateFileProgress(completedCount, files.length)
        return result
      }).then(result => results.push(result))
    }

    await pool.waitForAll()
    return results
  }
  
  /** 合并同一文件的分段分析结果（大文件可能跨多个 chunk） */
  mergeModuleResults(results) {
    const byPath = new Map()
    for (const r of results) {
      if (!byPath.has(r.path)) {
        byPath.set(r.path, { name: r.name, path: r.path, lang: r.lang, analyses: [] })
      }
      byPath.get(r.path).analyses.push(r.fullAnalysis)
    }
    return Array.from(byPath.values()).map(m => ({
      name: m.name,
      path: m.path,
      lang: m.lang,
      fullAnalysis: m.analyses.length === 1 ? m.analyses[0] : m.analyses.join('\n\n---\n\n')
    }))
  }

  /** 从模块分析结果中提取业务标签，构建业务→代码索引 */
  buildBusinessIndex(modules) {
    const byConcept = new Map()
    const byFile = {}

    for (const m of modules) {
      const analysis = m.fullAnalysis || ''
      const tags = this.extractBusinessTags(analysis)
      const rules = this.extractBusinessRules(analysis)

      byFile[m.path] = { tags, rules }

      for (const tag of tags) {
        const trimmed = tag.trim()
        if (!trimmed) continue
        if (!byConcept.has(trimmed)) {
          byConcept.set(trimmed, [])
        }
        if (!byConcept.get(trimmed).some(e => e.path === m.path)) {
          byConcept.get(trimmed).push({ path: m.path, summary: tags[0] || '业务逻辑' })
        }
      }
    }

    return {
      byConcept: Array.from(byConcept.entries()).map(([concept, files]) => ({ concept, files })),
      byFile
    }
  }

  /** 从分析文本中提取业务标签（支持多种格式） */
  extractBusinessTags(text) {
    const tags = []
    const patterns = [
      /###\s*1\.\s*业务标签\s*\n([^\n#]+)/i,
      /###\s*业务标签\s*\n([^\n#]+)/i,
      /业务标签[：:]\s*([^\n#]+)/i
    ]
    for (const re of patterns) {
      const m = text.match(re)
      if (m) {
        const part = m[1].replace(/\|/g, ' ').split(/[\s,，、]+/).filter(Boolean)
        tags.push(...part)
        break
      }
    }
    return [...new Set(tags)]
  }

  /** 从分析文本中提取业务规则（表格行） */
  extractBusinessRules(text) {
    const rules = []
    const tableMatch = text.match(/\|\s*业务规则\s*\|[^\n]+\n([\s\S]*?)(?=\n\n|\n###|$)/i)
    if (tableMatch) {
      const rows = tableMatch[1].trim().split('\n').filter(r => r.includes('|'))
      for (const row of rows) {
        const cells = row.split('|').map(c => c.trim()).filter(Boolean)
        if (cells.length >= 2) {
          rules.push({ rule: cells[0], lines: cells[1] })
        }
      }
    }
    return rules
  }

  buildChunks(files, repoPath) {
    const chunks = []
    let currentChunk = { content: '', files: [] }
    const maxChars = MAX_CHARS - SYSTEM_PROMPT_RESERVE
    const headerOverhead = 150

    const addBlock = (block, fileEntry) => {
      if (currentChunk.content.length + block.length > maxChars && currentChunk.files.length > 0) {
        chunks.push(currentChunk)
        currentChunk = { content: '', files: [] }
      }
      currentChunk.content += block
      if (fileEntry) currentChunk.files.push(fileEntry)
    }

    for (const file of files) {
      const fileContent = this.analyzer.readFileContent(file.fullPath)
      if (!fileContent || !fileContent.content) continue

      const lines = fileContent.content.split('\n')
      const maxSegmentChars = maxChars - headerOverhead

      if (fileContent.content.length <= maxSegmentChars) {
        const fileBlock = `### 文件: ${file.path}\n\`\`\`${file.lang}\n${fileContent.content}\n\`\`\`\n\n`
        addBlock(fileBlock, file)
      } else {
        let offset = 0
        let segmentIndex = 0
        const totalSegments = Math.ceil(fileContent.content.length / maxSegmentChars)

        while (offset < lines.length) {
          const segmentLines = []
          let segmentLen = 0

          while (offset < lines.length) {
            const line = lines[offset]
            const lineLen = (line?.length ?? 0) + 1
            if (segmentLen + lineLen > maxSegmentChars && segmentLines.length > 0) break
            segmentLines.push(line)
            segmentLen += lineLen
            offset++
          }

          const segmentContent = segmentLines.join('\n')
          const startLine = offset - segmentLines.length + 1
          const endLine = offset
          const segmentHint = totalSegments > 1 ? ` (第 ${segmentIndex + 1}/${totalSegments} 段, 行 ${startLine}-${endLine})` : ''
          const fileBlock = `### 文件: ${file.path}${segmentHint}\n\`\`\`${file.lang}\n${segmentContent}\n\`\`\`\n\n`
          addBlock(fileBlock, file)
          segmentIndex++
        }
      }
    }

    if (currentChunk.files.length > 0) {
      chunks.push(currentChunk)
    }

    return chunks
  }
  
  /**
   * 分析单个文件（带项目概览上下文）
   * 根据文件大小决定直接分析或分段分析
   */
  async analyzeFileWithContext(repoPath, file, pkg, projectOverview, fileCache, codePreprocessor) {
    let fileContent
    if (fileCache && fileCache.has(file.fullPath)) {
      fileContent = { content: fileCache.read(file.fullPath), truncated: false, totalLines: 0 }
    } else {
      fileContent = this.analyzer.readFileContent(file.fullPath)
      if (fileCache) {
        fileCache.read(file.fullPath) // Cache it
      }
    }
    
    if (!fileContent?.content) {
      return { name: file.path, path: file.path, lang: file.lang, fullAnalysis: '无法读取文件内容' }
    }

    // 使用代码预处理器优化内容
    if (codePreprocessor) {
      fileContent.content = codePreprocessor.compress(fileContent.content)
    }

    const tokens = this.estimateTokens(fileContent.content)
    const maxTokens = this.llm?.maxFileTokens || 6000

    if (tokens <= maxTokens) {
      // 小文件：直接分析
      return this.analyzeSingleFile(file, fileContent.content, pkg, projectOverview)
    } else {
      // 大文件：拆分后分析再合并
      return this.analyzeLargeFile(file, fileContent.content, pkg, projectOverview, maxTokens)
    }
  }

  /**
   * 估算文本的 token 数量
   */
  estimateTokens(content) {
    // 粗略估算：1 token ≈ 4 字符（中文）或按长度比例
    return Math.ceil(content.length * TOKENS_PER_CHAR)
  }

  /**
   * 分析单个文件（小文件）
   */
  async analyzeSingleFile(file, content, pkg, projectOverview) {
    const systemPrompt = PromptTemplates.getFileAnalysisTemplate()
    
    const userMsg = `包名: ${pkg?.name || '未知'}
业务领域: ${pkg?.description || '请根据代码推断'}

文件路径: ${file.path}
语言: ${file.lang}

代码内容:
\`\`\`${file.lang}
${content}
\`\`\`

请分析以上文件，按 YAML 格式输出。`

    try {
      const response = await this.llm.chatWithSystem(systemPrompt, userMsg, { max_tokens: 3000 })
      
      // 解析 YAML 响应
      const parsed = this.parseYamlResponse(response)
      
      return { 
        name: file.path, 
        path: file.path, 
        lang: file.lang, 
        fullAnalysis: this.formatYamlToMarkdown(parsed, file.path),  // 转换为 Markdown 用于显示
        yamlData: parsed  // 原始结构化数据
      }
    } catch (e) {
      return { 
        name: file.path, 
        path: file.path, 
        lang: file.lang, 
        fullAnalysis: `分析失败: ${e.message}`,
        yamlData: null
      }
    }
  }

  /**
   * 解析 YAML 响应，提取并解析 YAML 块
   */
  parseYamlResponse(response) {
    try {
      // 提取 YAML 块
      const yamlMatch = response.match(/```yaml\n([\s\S]*?)\n```/) ||
                       response.match(/```\n([\s\S]*?)\n```/) ||
                       [null, response]
      const yamlContent = yamlMatch[1].trim()
      
      // 解析为对象
      return yaml.load(yamlContent)
    } catch (e) {
      // 解析失败，返回原始文本包装的对象
      return {
        business_tags: [],
        file_purpose: '解析失败',
        business_responsibility: '',
        functions: [],
        business_rules: [],
        core_flow: [],
        upstream_downstream: { calls: [], called_by: [] },
        _raw: response,
        _parseError: e.message
      }
    }
  }

  /**
   * 将 YAML 数据格式化为 Markdown 用于显示
   */
  formatYamlToMarkdown(data, filePath) {
    if (!data || data._parseError) {
      return data?._raw || '解析失败'
    }

    const sections = []
    
    // 1. 业务标签
    if (data.business_tags?.length > 0) {
      sections.push(`### 1. 业务标签\n${data.business_tags.map(t => `- ${t}`).join('\n')}`)
    }
    
    // 2. 文件功能说明
    if (data.file_purpose) {
      sections.push(`### 2. 文件功能说明\n${data.file_purpose}`)
    }
    
    // 3. 业务职责
    if (data.business_responsibility) {
      sections.push(`### 3. 业务职责\n${data.business_responsibility}`)
    }
    
    // 4. 功能模块说明
    if (data.functions?.length > 0) {
      const funcTable = data.functions.map(f => 
        `| \`${f.name}(${f.params || ''})\` | ${f.description || ''} | ${f.lines || ''} |`
      ).join('\n')
      sections.push(`### 4. 功能模块说明\n\n| 函数 | 描述 | 行号 |\n|------|------|------|\n${funcTable}`)
    }
    
    // 5. 业务规则
    if (data.business_rules?.length > 0) {
      const ruleTable = data.business_rules.map(r => 
        `| ${r.rule || ''} | ${r.lines || ''} | ${r.function || ''} |`
      ).join('\n')
      sections.push(`### 5. 业务规则与代码位置\n\n| 业务规则 | 行号 | 实现函数 |\n|----------|------|----------|\n${ruleTable}`)
    }
    
    // 6. 核心流程
    if (data.core_flow?.length > 0) {
      const flowTable = data.core_flow.map(f => 
        `| ${f.step || ''} | ${f.meaning || ''} | ${f.lines || ''} |`
      ).join('\n')
      sections.push(`### 6. 核心流程与代码位置\n\n| 步骤 | 业务含义 | 行号 |\n|------|----------|------|\n${flowTable}`)
    }
    
    // 7. 上下游调用
    const upstream = data.upstream_downstream
    if (upstream && (upstream.calls?.length > 0 || upstream.called_by?.length > 0)) {
      let upstreamMd = '### 7. 上下游调用\n'
      if (upstream.calls?.length > 0) {
        upstreamMd += '\n**调用其他模块：**\n' + 
          upstream.calls.map(c => `- 调用 ${c.module || ''}：${c.lines || ''}`).join('\n')
      }
      if (upstream.called_by?.length > 0) {
        upstreamMd += '\n\n**被其他模块调用：**\n' + 
          upstream.called_by.map(c => `- 被 ${c.module || ''} 调用：在 ${c.location || ''} 中`).join('\n')
      }
      sections.push(upstreamMd)
    }
    
    return sections.join('\n\n---\n\n')
  }

  /**
   * 分析大文件（分段分析后合并）
   */
  async analyzeLargeFile(file, content, pkg, projectOverview, maxTokens) {
    // 1. 拆分为多个段
    const segments = this.splitFileByTokens(content, maxTokens)
    this.progress.startLargeFile(file.path, segments.length)

    // 2. 串行分析各段（带上下文传递）
    const segmentResults = []
    let previousContext = null  // 前一段的上下文

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      this.progress.updateSegmentProgress(i + 1, segments.length)

      const result = await this.analyzeFileSegment(
        file, seg, i + 1, segments.length, pkg, projectOverview, previousContext
      )
      segmentResults.push(result)

      // 提取本段上下文，传递给下一段
      previousContext = this.extractSegmentContext(result, i + 1)
    }

    // 3. 合并结果
    this.progress.startLLMCall('合并分段结果')
    const mergedResult = await this.mergeSegmentResults(file, segmentResults, projectOverview)
    this.progress.finishLLMCall('分段合并完成', 0)

    return {
      name: file.path,
      path: file.path,
      lang: file.lang,
      fullAnalysis: mergedResult.fullAnalysis,
      yamlData: mergedResult.yamlData
    }
  }

  /**
   * 从分段分析结果中提取关键上下文信息，传递给下一段
   */
  extractSegmentContext(segmentResult, segmentIndex) {
    const data = segmentResult.data
    if (!data) return null

    // 提取关键信息作为上下文
    const context = {
      segmentIndex,
      summary: data.segment_summary || '',
      functions: (data.functions || []).map(f => ({
        name: f.name,
        description: f.description?.slice(0, 100)  // 限制长度
      })),
      businessTags: data.business_tags || [],
      lastFunction: data.functions?.length > 0 
        ? data.functions[data.functions.length - 1].name 
        : null
    }

    return context
  }

  /**
   * 分析文件的单个分段
   * @param {object} previousContext - 前一段的上下文信息（第2段及以后传入）
   */
  async analyzeFileSegment(file, segment, segmentIndex, totalSegments, pkg, projectOverview, previousContext = null) {
    // 构建上下文提示
    let contextPrompt = ''
    if (previousContext) {
      const funcList = previousContext.functions?.map(f => `- ${f.name}: ${f.description}`).join('\n') || '无'
      contextPrompt = `
## 前文概况（这是第${segmentIndex}段，前面已有分析）
前一段（第${previousContext.segmentIndex}段）的关键信息：
- 前文概述：${previousContext.summary || '未提供'}
- 前文业务标签：${previousContext.businessTags?.join('、') || '无'}
- 前文主要函数：
${funcList}
- 前文结束位置：${previousContext.lastFunction || '未知'}

**分析提示**：本段代码是文件的后续部分，可能与前文有关联（如被前文函数调用、或调用前文函数、或延续前文的业务逻辑）。请在分析时考虑这种关联性。
`
    }

    const systemPrompt = `你是一位业务分析师，擅长从代码中提炼业务逻辑。

## 项目全景背景（分析时请参考）
${projectOverview}
${contextPrompt}

## 你的任务
这是大文件的分段分析（第 ${segmentIndex}/${totalSegments} 段，行 ${segment.startLine}-${segment.startLine + segment.lines - 1}）。
请分析这段代码的业务逻辑，按 YAML 格式输出：

\`\`\`yaml
business_tags:                    # 本段涉及的关键词（3-5个）
  - 标签1
  - 标签2

segment_summary:                  # 本段功能概述（一句话概括）
  简要描述本段代码的主要功能

functions:                        # 本段中的函数列表
  - name: 函数名
    description: 功能描述
    lines: 行 X-Y                  # 相对于整个文件的绝对行号

business_rules:                   # 业务规则
  - rule: 规则描述
    lines: 行 X-Y
    function: 实现函数名

core_flow:                        # 核心流程
  - step: 1
    meaning: 业务步骤描述
    lines: 行 X-Y

context_notes:                    # 上下文关联说明（可选）
  说明本段与前文的关联，如"本段函数X被前文函数Y调用"或"本段延续前文的数据处理逻辑"
\`\`\`

注意：
1. 严格遵循 YAML 格式，使用缩进
2. 行号是相对于整个文件的绝对行号（从 ${segment.startLine} 开始）
3. 如果是后续段，请在 context_notes 中说明与前文的关联
4. 只输出 YAML 代码块，不要有其他文字`

    const userMsg = `文件路径: ${file.path} (第 ${segmentIndex}/${totalSegments} 段)
包名: ${pkg?.name || '未知'}

代码内容 (行 ${segment.startLine} 开始):
\`\`\`${file.lang}
${segment.content}
\`\`\`

请分析以上代码段，按 YAML 格式输出。`

    try {
      const response = await this.llm.chatWithSystem(systemPrompt, userMsg, { max_tokens: 2000 })
      // 解析 YAML 并返回结构化数据
      const parsed = this.parseYamlResponse(response)
      return { yaml: response, data: parsed }
    } catch (e) {
      return { yaml: `第 ${segmentIndex} 段分析失败: ${e.message}`, data: null }
    }
  }

  /**
   * 按 token 数量拆分文件内容
   */
  splitFileByTokens(content, maxTokens) {
    const lines = content.split('\n')
    const maxChars = Math.floor(maxTokens / TOKENS_PER_CHAR)

    const segments = []
    let currentSegment = []
    let currentChars = 0
    let currentStartLine = 1

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const lineChars = line.length + 1

      if (currentChars + lineChars > maxChars && currentSegment.length > 0) {
        segments.push({
          content: currentSegment.join('\n'),
          startLine: currentStartLine,
          lines: currentSegment.length
        })
        currentStartLine += currentSegment.length
        currentSegment = []
        currentChars = 0
      }

      currentSegment.push(line)
      currentChars += lineChars
    }

    if (currentSegment.length > 0) {
      segments.push({
        content: currentSegment.join('\n'),
        startLine: currentStartLine,
        lines: currentSegment.length
      })
    }

    return segments
  }

  /**
   * 合并分段分析结果
   */
  async mergeSegmentResults(file, segmentResults, projectOverview) {
    // 提取各段的数据
    const segmentDataList = segmentResults.map(r => r.data).filter(Boolean)
    
    // 如果只有一段或有数据的一段
    if (segmentDataList.length === 1) {
      const yamlData = segmentDataList[0]
      return {
        fullAnalysis: this.formatYamlToMarkdown(yamlData, file.path),
        yamlData: yamlData
      }
    }
    if (segmentDataList.length === 0) {
      // 没有解析成功的数据，拼接原始文本
      const rawMarkdown = `# ${file.path}\n\n## 分段分析结果\n\n${segmentResults.map((r, i) => `### 段 ${i + 1}\n${r.yaml || r}`).join('\n\n---\n\n')}`
      return {
        fullAnalysis: rawMarkdown,
        yamlData: null
      }
    }

    // 多段时，使用 LLM 合并为一个完整分析
    const combinedSystem = `你是一位技术文档整理专家。以下是一个文件的分段 YAML 分析结果，请整合为一个完整的 YAML 分析报告。

## 项目全景背景
${projectOverview}

## 合并要求
1. 统一业务标签（去重、分类）
2. 合并功能模块说明（去除重复）
3. 整理业务规则表格（标注完整行号范围）
4. 整合核心流程步骤（按顺序编号）
5. 保持 YAML 格式规范

## 输出格式
\`\`\`yaml
business_tags:
  - 标签1
  - 标签2

file_purpose: 文件功能说明

business_responsibility: 业务职责

functions:
  - name: 函数名
    params: 参数
    description: 功能描述
    lines: 行 X-Y

business_rules:
  - rule: 规则描述
    lines: 行 X-Y
    function: 函数名

core_flow:
  - step: 1
    meaning: 业务步骤
    lines: 行 X-Y

upstream_downstream:
  calls: []
  called_by: []
\`\`\`

只输出 YAML 代码块，不要有其他文字。`

    const combinedUser = `文件: ${file.path}
语言: ${file.lang}

各段 YAML 数据:
${segmentDataList.map((data, i) => `\n--- 段 ${i + 1} ---\n${yaml.dump(data)}`).join('')}

请整合以上数据，输出统一的 YAML 格式分析报告。`

    try {
      const response = await this.llm.chatWithSystem(combinedSystem, combinedUser, { max_tokens: 4000 })
      const parsed = this.parseYamlResponse(response)
      return {
        fullAnalysis: this.formatYamlToMarkdown(parsed, file.path),
        yamlData: parsed
      }
    } catch (e) {
      // 如果合并失败，尝试手动合并数据
      const merged = this.manualMergeSegmentData(segmentDataList)
      return {
        fullAnalysis: this.formatYamlToMarkdown(merged, file.path),
        yamlData: merged
      }
    }
  }

  /**
   * 手动合并分段数据（当 LLM 合并失败时使用）
   */
  manualMergeSegmentData(segmentDataList) {
    const merged = {
      business_tags: [],
      file_purpose: '',
      business_responsibility: '',
      functions: [],
      business_rules: [],
      core_flow: [],
      upstream_downstream: { calls: [], called_by: [] }
    }

    const tagSet = new Set()
    
    for (const data of segmentDataList) {
      // 合并标签（去重）
      if (data.business_tags) {
        data.business_tags.forEach(t => tagSet.add(t))
      }
      
      // 使用第一个非空的文件用途和职责
      if (!merged.file_purpose && data.file_purpose) {
        merged.file_purpose = data.file_purpose
      }
      if (!merged.business_responsibility && data.business_responsibility) {
        merged.business_responsibility = data.business_responsibility
      }
      
      // 合并函数、规则、流程
      if (data.functions) merged.functions.push(...data.functions)
      if (data.business_rules) merged.business_rules.push(...data.business_rules)
      if (data.core_flow) merged.core_flow.push(...data.core_flow)
      
      // 合并上下游
      if (data.upstream_downstream?.calls) {
        merged.upstream_downstream.calls.push(...data.upstream_downstream.calls)
      }
      if (data.upstream_downstream?.called_by) {
        merged.upstream_downstream.called_by.push(...data.upstream_downstream.called_by)
      }
    }

    merged.business_tags = Array.from(tagSet)
    return merged
  }

  async analyzeFileChunk(repoPath, chunk, pkg) {
    const systemPrompt = `你是一位业务分析师，擅长从代码中提炼业务逻辑，并建立业务与代码的映射关系。

分析目标：帮助读者从业务概念/流程出发，快速定位到实现它的代码位置。用业务语言描述，避免堆砌技术细节。

每个文件必须包含以下内容，且每条业务规则、流程步骤都必须标注具体行号（格式：行 X 或 行 X-Y）：

### 1. 业务标签（3-5个关键词，用于检索）
如：订单创建、库存扣减、优惠券校验

### 2. 文件功能说明
用一句话说明该文件的技术功能和主要作用（如：提供 XX 接口、封装 XX 逻辑、处理 XX 请求等）。

### 3. 业务职责
尽可能简短的说明该文件在业务中的职责。

### 4. 功能模块说明
列出文件中的主要函数/模块，格式：\`函数名(参数)\` - 功能描述 (行号)

### 5. 业务规则与代码位置（表格）
| 业务规则 | 行号 | 实现函数 |
|----------|------|----------|
| 规则描述 | 行 45-52 | 函数名 |

### 6. 核心流程与代码位置（表格）
| 步骤 | 业务含义 | 行号 |
|------|----------|------|
| 1 | 业务步骤描述 | 行 30-45 |

### 7. 上下游调用
- 调用 XXX 模块：行 XX
- 被 YYY 调用：在 ZZZ 文件中

注意：行号必须准确，便于读者定位代码。`
    
    const userMsg = `包名: ${pkg?.name || '未知'}
业务领域: ${pkg?.description || '请根据代码推断'}

代码文件:
${chunk.content}

请逐个分析以上文件，按上述格式输出，每个文件用 --- 分隔。`
    
    try {
      const response = await this.llm.chatWithSystem(systemPrompt, userMsg, { max_tokens: 6000 })
      
      return chunk.files.map(file => ({
        name: file.path,
        path: file.path,
        lang: file.lang,
        fullAnalysis: response
      }))
    } catch (e) {
      return chunk.files.map(file => ({
        name: file.path,
        path: file.path,
        lang: file.lang,
        fullAnalysis: `分析失败: ${e.message}`
      }))
    }
  }
  
  async saveReport(repoName, report) {
    const dir = path.join(this.outputDir, repoName)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }

    if (this.splitReport === 'section' || this.splitReport === 'section-by-dir') {
      this.saveSplitReport(dir, repoName, report)
    } else {
      const mdPath = path.join(dir, 'analysis.md')
      fs.writeFileSync(mdPath, this.generateMarkdown(report), 'utf8')
      console.log(`  💾 报告已保存: ${mdPath}`)
    }

    if (this.outputFormat === 'both' || this.secondPass?.enabled) {
      fs.writeFileSync(
        path.join(dir, 'analysis.json'),
        JSON.stringify(report, null, 2),
        'utf8'
      )
    }
  }

  /**
   * 二轮分析：基于首轮报告做深度分析（流程、风险、优化）
   * @param {string} reportDir - 首轮报告目录
   * @param {string} repoName - 仓库名
   * @returns {{ success: boolean, files: string[] }}
   */
  async runSecondPass(reportDir, repoName) {
    const cfg = this.secondPass
    if (!cfg?.enabled || !cfg.dimensions?.length) {
      return { success: false, files: [], reason: '二轮未启用或维度为空' }
    }

    const overviewPath = path.join(reportDir, '00-overview.md')
    if (!fs.existsSync(overviewPath)) {
      console.log(`  ⚠️ 二轮跳过: 首轮报告不存在 (${reportDir})`)
      return { success: false, files: [], reason: '首轮报告不存在' }
    }

    console.log(`  📋 二轮分析: ${repoName}`)
    const loader = new SecondPassLoader()
    const analyzer = new SecondPassAnalyzer({
      llm: this.llm,
      dimensions: cfg.dimensions,
      retryOnFail: cfg.retryOnFail ?? 1,
      retryDelayMs: cfg.retryDelayMs ?? 1000,
      retryMaxDelayMs: cfg.retryMaxDelayMs ?? 10000
    })

    const context = loader.loadContext(reportDir, {
      strategy: cfg.summaryStrategy || 'overview+index+sample',
      maxChars: cfg.maxContextChars || 80000,
      preferJson: cfg.preferJsonInput !== false
    })

    const { results, failed } = await analyzer.analyzeAll(context, repoName)
    const savedFiles = []

    const createdAt = new Date().toISOString()
    for (const [dim, content] of Object.entries(results)) {
      const filename = analyzer.getOutputFile(dim)
      if (filename && content) {
        const filePath = path.join(reportDir, filename)
        const withMeta = content.startsWith('> 创建时间:') ? content : `> 创建时间: ${createdAt}\n\n${content}`
        fs.writeFileSync(filePath, withMeta, 'utf8')
        savedFiles.push(filename)
        console.log(`     ✓ ${filename}`)
      }
    }

    if (savedFiles.length) {
      this._updateReadmeWithSecondPass(reportDir, repoName, savedFiles)
      updateReadmeWithSummary(reportDir)
    }

    if (failed.length) {
      console.log(`     ⚠️ 失败维度: ${failed.join(', ')}`)
    }

    if (savedFiles.length > 0) {
      this._writeLastAnalyzed(reportDir)
    }
    return { success: savedFiles.length > 0, files: savedFiles, failed }
  }

  _updateReadmeWithSecondPass(reportDir, repoName, secondPassFiles) {
    const readmePath = path.join(reportDir, 'README.md')
    if (!fs.existsSync(readmePath)) return

    let content = fs.readFileSync(readmePath, 'utf8')
    const linkTable = {
      '03-flow-analysis.md': '跨文件流程与调用链',
      '04-risk-analysis.md': '风险点与异常处理',
      '05-optimization.md': '优化与重构建议'
    }

    const toAdd = secondPassFiles.filter(f => linkTable[f] && !content.includes(`[${f}]`))
    if (!toAdd.length) return

    const newRows = toAdd.map(f => `| [${f}](./${f}) | ${linkTable[f]} |`).join('\n')
    const insertMarker = '| [02-business-index.md](./02-business-index.md) | 业务-代码索引 |'
    if (content.includes(insertMarker)) {
      content = content.replace(insertMarker, insertMarker + '\n' + newRows)
      fs.writeFileSync(readmePath, content, 'utf8')
    }
  }

  /** 拆分报告为多个文件 */
  saveSplitReport(dir, repoName, report) {
    const filesDir = path.join(dir, 'files')
    if (!fs.existsSync(filesDir)) fs.mkdirSync(filesDir, { recursive: true })

    const baseMeta = `> 创建时间: ${report.analyzedAt}\n\n`
    const savedFiles = []

    // 1. 概述
    const overviewMd = `# ${repoName} - 项目概述\n\n${baseMeta}${report.overview}\n\n---\n\n## 代码统计\n\n| 指标 | 数值 |\n|------|------|\n| 总文件数 | ${report.stats.totalFiles} |\n| 总代码行数 | ${report.stats.totalLines} |\n\n### 语言分布\n\n| 语言 | 文件数 |\n|------|--------|\n${Object.entries(report.stats.byLanguage).map(([lang, count]) => `| ${lang} | ${count} |`).join('\n')}\n\n---\n\n## Package 信息\n\n${report.package ? `- **名称**: ${report.package.name}\n- **版本**: ${report.package.version}\n- **描述**: ${report.package.description || '无'}\n\n### 主要依赖\n\n${Object.keys(report.package.dependencies || {}).slice(0, 15).map(d => `- ${d}`).join('\n')}` : '无 package.json'}\n\n---\n\n*本报告由 AI 代码分析 Agent 自动生成*`
    const overviewPath = path.join(dir, '00-overview.md')
    fs.writeFileSync(overviewPath, overviewMd, 'utf8')
    savedFiles.push('00-overview.md')

    // 2. 文件分析（按目录或单文件拆分）
    if (this.splitReport === 'section-by-dir') {
      const byDir = new Map()
      for (const m of report.modules) {
        const topDir = m.path.split('/')[0] || 'root'
        if (!byDir.has(topDir)) byDir.set(topDir, [])
        byDir.get(topDir).push(m)
      }
      for (const [d, modules] of byDir) {
        const safeName = d.replace(/[^a-zA-Z0-9_-]/g, '_')
        const md = this.generateFilesSection(modules, repoName, report.analyzedAt)
        const filePath = path.join(dir, `01-files-${safeName}.md`)
        fs.writeFileSync(filePath, md, 'utf8')
        savedFiles.push(path.basename(filePath))
      }
    } else {
      const filesMd = this.generateFilesSection(report.modules, repoName, report.analyzedAt)
      const filesPath = path.join(dir, '01-files-analysis.md')
      fs.writeFileSync(filesPath, filesMd, 'utf8')
      savedFiles.push('01-files-analysis.md')
    }

    // 3. 业务索引
    if (this.reports.businessIndex) {
      const indexMd = this.generateBusinessIndexSection(report, repoName)
      const indexPath = path.join(dir, '02-business-index.md')
      fs.writeFileSync(indexPath, indexMd, 'utf8')
      savedFiles.push('02-business-index.md')
    }

    // 4. 依赖关系图
    if (this.reports.dependencies && report.dependencies?.mermaid) {
      const depsMd = `# ${repoName} - 依赖关系图\n\n${baseMeta}${report.dependencies.mermaid}\n\n---\n\n*本报告由 AI 代码分析 Agent 自动生成*`
      fs.writeFileSync(path.join(dir, '06-dependencies.md'), depsMd, 'utf8')
      savedFiles.push('06-dependencies.md')
    }

    // 5. API 文档
    const apiDocMd = this.generateApiDocSection(report, repoName)
    if (apiDocMd) {
      fs.writeFileSync(path.join(dir, '07-api-doc.md'), apiDocMd, 'utf8')
      savedFiles.push('07-api-doc.md')
    }

    // 6. 代码健康度分析
    if (this.reports.healthAnalysis && report.healthAnalysis) {
      const healthAnalyzer = new HealthAnalyzer()
      const healthMd = healthAnalyzer.generateReport(report.healthAnalysis, repoName)
      fs.writeFileSync(path.join(dir, '08-health-analysis.md'), healthMd, 'utf8')
      savedFiles.push('08-health-analysis.md')
    }

    // 6. 索引 README
    const readmeMd = `# ${repoName} - 代码分析报告

> 创建时间: ${report.analyzedAt}

本报告已拆分为多个文件，便于查阅：

| 文件 | 说明 |
|------|------|
| [00-overview.md](./00-overview.md) | 项目概述、代码统计、Package 信息 |
${savedFiles.filter(f => f.startsWith('01-')).map(f => `| [${f}](./${f}) | 文件分析 |`).join('\n')}
${savedFiles.includes('02-business-index.md') ? '| [02-business-index.md](./02-business-index.md) | 业务-代码索引 |' : ''}
${savedFiles.includes('03-flow-analysis.md') ? '| [03-flow-analysis.md](./03-flow-analysis.md) | 跨文件流程与调用链 |' : ''}
${savedFiles.includes('04-risk-analysis.md') ? '| [04-risk-analysis.md](./04-risk-analysis.md) | 风险点与异常处理 |' : ''}
${savedFiles.includes('05-optimization.md') ? '| [05-optimization.md](./05-optimization.md) | 优化与重构建议 |' : ''}
${savedFiles.includes('06-dependencies.md') ? '| [06-dependencies.md](./06-dependencies.md) | 依赖关系图 |' : ''}
${savedFiles.includes('07-api-doc.md') ? '| [07-api-doc.md](./07-api-doc.md) | API 文档 |' : ''}
${savedFiles.includes('08-health-analysis.md') ? '| [08-health-analysis.md](./08-health-analysis.md) | 代码健康度 |' : ''}

---
*本报告由 AI 代码分析 Agent 自动生成*
`
    fs.writeFileSync(path.join(dir, 'README.md'), readmeMd, 'utf8')
    console.log(`  💾 报告已拆分保存: ${dir}`)
    console.log(`     - ${savedFiles.join('\n     - ')}`)
  }

  generateFilesSection(modules, repoName, createdAt) {
    const meta = createdAt ? `> 创建时间: ${createdAt}\n\n` : ''
    return `# ${repoName} - 文件分析

${meta}---

${modules.map(m => `### ${m.path}

${m.fullAnalysis || m.description}

---
`).join('\n')}

*本报告由 AI 代码分析 Agent 自动生成*
`
  }

  generateBusinessIndexSection(report, repoName) {
    const meta = report.analyzedAt ? `> 创建时间: ${report.analyzedAt}\n\n` : ''
    return `# ${repoName} - 业务-代码索引

${meta}> 按业务概念查找对应代码位置

## 按业务概念查找

| 业务概念 | 相关文件 | 说明 |
|----------|----------|------|
${(report.businessIndex?.byConcept || []).flatMap(({ concept, files }) =>
  files.map(f => `| ${concept} | \`${f.path}\` | ${f.summary || '-'} |`)
).join('\n') || '| - | 暂无 | - |'}

## 按文件查业务标签

| 文件 | 业务标签 |
|------|----------|
${Object.entries(report.businessIndex?.byFile || {}).map(([p, d]) =>
  `| \`${p}\` | ${(d.tags || []).join('、') || '-'} |`
).join('\n') || '| - | - |'}

## API 路由

${report.apis.length > 0 ? report.apis.map(api => `- \`${api}\``).join('\n') : '未检测到 API 路由'}

---
*本报告由 AI 代码分析 Agent 自动生成*
`
  }

  generateApiDocSection(report, repoName) {
    const details = report.apiDetails || []
    if (!details.length) return ''
    const meta = report.analyzedAt ? `> 创建时间: ${report.analyzedAt}\n\n` : ''
    const byPath = new Map()
    for (const d of details) {
      const key = `${d.method} ${d.path}`
      if (!byPath.has(key)) byPath.set(key, [])
      byPath.get(key).push(d.file)
    }
    const rows = [...byPath.entries()].map(([k, files]) => {
      const [method, p] = k.split(' ', 2)
      return `| ${method} | \`${p}\` | ${[...new Set(files)].join(', ')} |`
    })
    return `# ${repoName} - API 文档\n\n${meta}## 路由列表\n\n| 方法 | 路径 | 定义位置 |\n|------|------|----------|\n${rows.join('\n')}\n\n---\n\n*本报告由 AI 代码分析 Agent 自动生成*`
  }
  
  generateMarkdown(report) {
    let md = `# ${report.repoName} - 代码分析报告

> 创建时间: ${report.analyzedAt}

---

## 项目概述

${report.overview}

---

## 代码统计

| 指标 | 数值 |
|------|------|
| 总文件数 | ${report.stats.totalFiles} |
| 总代码行数 | ${report.stats.totalLines} |

### 语言分布

| 语言 | 文件数 |
|------|--------|
${Object.entries(report.stats.byLanguage).map(([lang, count]) => `| ${lang} | ${count} |`).join('\n')}

---

## 文件分析

${report.modules.map(m => `### ${m.path}

${m.fullAnalysis || m.description}

---
`).join('\n')}

## 业务-代码索引

> 按业务概念查找对应代码位置

### 按业务概念查找

| 业务概念 | 相关文件 | 说明 |
|----------|----------|------|
${(report.businessIndex?.byConcept || []).flatMap(({ concept, files }) =>
  files.map(f => `| ${concept} | \`${f.path}\` | ${f.summary || '-'} |`)
).join('\n') || '| - | 暂无 | - |'}

### 按文件查业务标签

| 文件 | 业务标签 |
|------|----------|
${Object.entries(report.businessIndex?.byFile || {}).map(([p, d]) =>
  `| \`${p}\` | ${(d.tags || []).join('、') || '-'} |`
).join('\n') || '| - | - |'}

---

## API 路由

${report.apis.length > 0 ? report.apis.map(api => `- \`${api}\``).join('\n') : '未检测到 API 路由'}

---

## Package 信息

${report.package ? `
- **名称**: ${report.package.name}
- **版本**: ${report.package.version}
- **描述**: ${report.package.description || '无'}

### 主要依赖

${Object.keys(report.package.dependencies || {}).slice(0, 15).map(d => `- ${d}`).join('\n')}
` : '无 package.json'}

---

*本报告由 AI 代码分析 Agent 自动生成*
`
    
    return md
  }
}

module.exports = {
  RepoAgent,
  PromisePool,
  ErrorLogger
}
