const fs = require('fs')
const path = require('path')
const LLMClient = require('../llm/client')
const CodeAnalyzer = require('./code_analyzer')
const SecondPassLoader = require('./second_pass_loader')
const SecondPassAnalyzer = require('./second_pass_analyzer')
const { updateReadmeWithSummary } = require('./readme_summarizer')
const { analyzeDependencies } = require('./dependency_analyzer')

// MiniMax M2.5: 输入输出总限制 204800 tokens，预留输出 8K + system 2K
const MAX_CONTEXT_TOKENS = 195000
const TOKENS_PER_CHAR = 0.25
const MAX_CHARS = Math.floor(MAX_CONTEXT_TOKENS * TOKENS_PER_CHAR)
const SYSTEM_PROMPT_RESERVE = 2000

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
    console.log(`\n🤖 Agent: 开始分析仓库 ${repoName}`)
    
    // 1. 基础分析
    console.log(`  📊 分析代码结构...`)
    const analysis = this.analyzer.analyze(repoPath)
    console.log(`  📁 发现 ${analysis.totalFiles} 个代码文件`)
    
    // 2. 获取 package.json
    const pkg = this.getPackageInfo(repoPath)
    
    // 3. 读取 README
    const readme = this.getReadme(repoPath)
    
    // 4. 生成概述
    console.log(`  📝 生成仓库概述...`)
    const overviewStart = Date.now()
    const overview = await this.generateOverview(repoName, pkg, readme, analysis)
    const durationOverview = Date.now() - overviewStart
    
    // 5. 分析核心模块
    console.log(`  🔍 分析核心模块...`)
    const modulesStart = Date.now()
    const modules = await this.analyzeModules(repoPath, analysis, pkg)
    const durationModules = Date.now() - modulesStart
    
    // 6. 分析 API
    console.log(`  🌐 分析 API...`)
    const apis = this.analyzer.detectAPIs(repoPath)
    const apiDetails = (typeof this.analyzer.detectAPIsDetailed === 'function')
      ? this.analyzer.detectAPIsDetailed(repoPath) : []

    // 7. 依赖关系图
    console.log(`  📦 分析依赖关系...`)
    const { mermaid: depsMermaid } = analyzeDependencies(repoPath, { maxNodes: 50 })

    // 8. 构建业务索引（业务概念 → 代码位置）
    const businessIndex = this.buildBusinessIndex(modules)

    // 9. 生成完整报告
    const report = {
      repoName,
      package: pkg,
      overview,
      stats: analysis.stats,
      modules,
      businessIndex,
      apis,
      apiDetails,
      dependencies: { mermaid: depsMermaid },
      analyzedAt: new Date().toISOString(),
      meta: {
        duration: { overview: durationOverview, modules: durationModules },
        status: { firstPass: 'ok' }
      }
    }
    
    // 10. 保存报告
    await this.saveReport(repoName, report)

    // 11. 二轮分析（可选）
    let secondPassResult = null
    if (this.secondPass?.enabled && this.secondPass?.autoRun) {
      try {
        const secondPassStart = Date.now()
        secondPassResult = await this.runSecondPass(reportDir, repoName)
        report.meta.duration.secondPass = Date.now() - secondPassStart
        report.meta.status.secondPass = this._buildSecondPassStatus(secondPassResult)
      } catch (e) {
        console.log(`  ⚠️ 二轮分析失败: ${e.message}`)
        report.meta.status.secondPass = { error: e.message }
      }
    }
    report.meta.duration.total = Date.now() - analyzeStart
    this._saveMeta(reportDir, report.meta)

    this._writeLastAnalyzed(reportDir)
    console.log(`  ✅ 分析完成`)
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
    } catch (_) {}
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
    } catch (_) {}
    const jsonPath = path.join(reportDir, 'analysis.json')
    if (fs.existsSync(jsonPath)) {
      try {
        const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
        report.meta = meta
        fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8')
      } catch (_) {}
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
  
  async analyzeModules(repoPath, analysis, pkg) {
    const files = analysis.files
    console.log(`  📂 开始分析 ${files.length} 个文件...`)
    
    const results = []
    const chunks = this.buildChunks(files, repoPath)
    console.log(`  📦 已分块为 ${chunks.length} 个批次`)
    
    const delayBetweenChunks = this.batch?.delayBetweenChunks ?? 0
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]
      console.log(`  🔍 分析批次 ${i + 1}/${chunks.length} (${chunk.files.length} 个文件)`)
      
      const analysisResult = await this.analyzeFileChunk(repoPath, chunk, pkg)
      results.push(...analysisResult)
      if (delayBetweenChunks > 0 && i < chunks.length - 1) {
        await new Promise(r => setTimeout(r, delayBetweenChunks))
      }
    }

    return this.mergeModuleResults(results)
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
    const indexMd = this.generateBusinessIndexSection(report, repoName)
    const indexPath = path.join(dir, '02-business-index.md')
    fs.writeFileSync(indexPath, indexMd, 'utf8')
    savedFiles.push('02-business-index.md')

    // 4. 依赖关系图
    if (report.dependencies?.mermaid) {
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

    // 6. 索引 README
    const readmeMd = `# ${repoName} - 代码分析报告

> 创建时间: ${report.analyzedAt}

本报告已拆分为多个文件，便于查阅：

| 文件 | 说明 |
|------|------|
| [00-overview.md](./00-overview.md) | 项目概述、代码统计、Package 信息 |
${savedFiles.filter(f => f.startsWith('01-')).map(f => `| [${f}](./${f}) | 文件分析 |`).join('\n')}
| [02-business-index.md](./02-business-index.md) | 业务-代码索引 |
${savedFiles.includes('06-dependencies.md') ? '| [06-dependencies.md](./06-dependencies.md) | 依赖关系图 |' : ''}
${savedFiles.includes('07-api-doc.md') ? '| [07-api-doc.md](./07-api-doc.md) | API 文档 |' : ''}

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

module.exports = RepoAgent
