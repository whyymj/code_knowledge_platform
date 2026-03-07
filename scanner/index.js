#!/usr/bin/env node
/**
 * 仓库扫描器 + AI 分析器 - 主入口
 *
 * 功能:
 * 1. 扫描 GitLab Team 仓库
 * 2. 提取元数据
 * 3. 使用 LLM 分析代码逻辑
 * 4. 生成详细文档
 *
 * 用法:
 *   node scanner/index.js [root_path]                          # 仅扫描
 *   node scanner/index.js [root_path] --analyze                 # 扫描+分析（所有报告）
 *   node scanner/index.js [root_path] --analyze --fast          # 快速模式（仅概述+文件分析）
 *   node scanner/index.js [root_path] --analyze --no-risk       # 跳过风险分析
 *   node scanner/index.js [root_path] --analyze --no-health     # 跳过健康度报告
 *   node scanner/index.js [root_path] --analyze --no-flow       # 跳过流程分析
 *   node scanner/index.js [root_path] --analyze --no-opt        # 跳过优化建议
 *   node scanner/index.js [root_path] --analyze --no-deps       # 跳过依赖关系图
 *   node scanner/index.js [root_path] --analyze --no-business   # 跳过业务索引
 */

const config = require('../config')
const Finder = require('./finder')
const Classifier = require('./classifier')
const JsExtractor = require('../extractors/js_extractor')
const FileStorage = require('../storage/file_storage')
const ReportGenerator = require('../storage/report')
const RepoAgentModule = require('../analyzer/repo_agent')
const RepoAgent = RepoAgentModule.RepoAgent

const args = process.argv.slice(2)
const posArgs = args.filter(a => !a.startsWith('-'))
const doAnalyze = args.includes('--analyze') || args.includes('-a')
const skipSecondPass = args.includes('--skip-second-pass') || args.includes('-S')
const dryRun = args.includes('--dry-run') || args.includes('-n')
const force = args.includes('--force') || args.includes('-f')
const incremental = args.includes('--incremental') || args.includes('-i')
const fastMode = args.includes('--fast') || args.includes('-F')
const skipHealth = args.includes('--no-health')
const skipRisk = args.includes('--no-risk')
const skipFlow = args.includes('--no-flow')
const skipOpt = args.includes('--no-opt')
const skipDeps = args.includes('--no-deps')
const skipBusiness = args.includes('--no-business')
const dimIdx = args.findIndex(a => a === '--dimensions' || a === '-d')
const dimensions = dimIdx >= 0 && args[dimIdx + 1]
  ? args[dimIdx + 1].split(',').map(s => s.trim()).filter(Boolean)
  : (args.find(a => a.startsWith('--dimensions='))?.split('=')[1]?.split(',').map(s => s.trim()).filter(Boolean) || null)
const rootPath = posArgs[0] || config.root

// 应用命令行参数到配置
if (fastMode) {
  config.reports.fastMode = true
}
if (skipHealth) {
  config.reports.healthAnalysis = false
}
if (skipRisk) {
  config.reports.riskAnalysis = false
}
if (skipFlow) {
  config.reports.flowAnalysis = false
}
if (skipOpt) {
  config.reports.optimization = false
}
if (skipDeps) {
  config.reports.dependencies = false
}
if (skipBusiness) {
  config.reports.businessIndex = false
}

async function main() {
  console.log('='.repeat(60))
  console.log('仓库扫描器 + AI 分析器 v2.0')
  console.log('='.repeat(60))
  console.log(`扫描目录: ${rootPath}`)
  console.log(`AI 分析: ${doAnalyze ? '开启' : '关闭'}`)
  if (dryRun) console.log('模式: dry-run（仅列出，不执行）')
  if (skipSecondPass && doAnalyze) console.log('二轮分析: 跳过')
  if (dimensions && dimensions.length) console.log(`二轮维度: ${dimensions.join(', ')}`)
  if (doAnalyze && config.batch?.skipRecentHours > 0 && !force) console.log(`近期跳过: ${config.batch.skipRecentHours}h 内已分析`)
  if (incremental && doAnalyze) console.log('模式: 增量分析（仅分析变更文件）')
  console.log('')
  
  // 1. 初始化文档存储（dry-run 不需要）
  const storage = new FileStorage(config.docs)
  if (!dryRun) {
    await storage.init()
    console.log('✓ 文档存储初始化完成')
  }

  // 2. 发现仓库
  const finder = new Finder(config)
  const repos = finder.findRepos(rootPath)
  console.log(`✓ 发现 ${repos.length} 个 Team 仓库`)
  
  // 3. 初始化组件
  const jsExtractor = new JsExtractor()
  const classifier = new Classifier()
  const reportGen = new ReportGenerator(config.output.report)
  
  // 4. 初始化 AI Agent (如果需要分析)
  let agent = null
  if (doAnalyze && !dryRun) {
    const secondPass = {
      ...config.secondPass,
      autoRun: !skipSecondPass,
      dimensions: dimensions || config.secondPass.dimensions
    }
    agent = new RepoAgent({
      outputDir: config.output.repoDocs,
      analyzer: config.analyzer,
      llm: config.llm,
      secondPass,
      batch: config.batch,
      concurrent: 2,
      reports: config.reports
    })
    console.log('✓ AI 分析 Agent 已初始化')

    // 显示启用的报告
    const enabledReports = []
    if (config.reports?.fastMode) {
      console.log('✓ 快速模式：仅生成核心报告（概述 + 文件分析）')
    } else {
      if (config.reports?.flowAnalysis) enabledReports.push('流程分析')
      if (config.reports?.riskAnalysis) enabledReports.push('风险分析')
      if (config.reports?.optimization) enabledReports.push('优化建议')
      if (config.reports?.dependencies) enabledReports.push('依赖关系')
      if (config.reports?.healthAnalysis) enabledReports.push('健康度')
      if (config.reports?.businessIndex) enabledReports.push('业务索引')
      if (enabledReports.length) {
        console.log(`✓ 启用报告: ${enabledReports.join(', ')}`)
      }
    }
  }
  
  if (dryRun) {
    console.log('待处理仓库:')
    repos.forEach((r, i) => console.log(`  ${i + 1}. ${r.name} (${r.path})`))
    console.log(`\n共 ${repos.length} 个，使用 --analyze 执行分析`)
    return
  }

  // 5. 逐个处理仓库
  let success = 0
  let failed = 0
  let analyzed = 0
  let skipped = 0

  for (let i = 0; i < repos.length; i++) {
    const repo = repos[i]
    const progress = `[${i + 1}/${repos.length}]`

    try {
      // 元数据提取
      const meta = jsExtractor.extract(repo.path) || {}

      // 分类
      const domain = classifier.classifyDomain(repo.name)
      const type = classifier.classifyType(repo.name, meta.language)

      // 合并数据
      const repoData = {
        name: repo.name,
        path: repo.path,
        remote: repo.remote,
        domain: domain,
        type: type,
        language: meta.language,
        framework: meta.framework,
        buildTool: meta.buildTool,
        version: meta.version,
        description: meta.description,
        readme: meta.readme
      }

      // 存入数据库
      await storage.saveRepo(repoData)
      success++

      console.log(`  ${progress} ${repo.name} -> ${domain} / ${meta.framework || 'N/A'}`)

      // AI 分析
      if (doAnalyze && agent) {
        try {
          console.log(`  ${progress} 🔍 开始 AI 分析...`)
          const result = await agent.analyze(repo.path, repo.name, { force, incremental })
          if (result !== null) analyzed++
          else skipped++
          const delay = config.batch?.delayBetweenRepos ?? 0
          if (delay > 0 && i < repos.length - 1) {
            console.log(`  ${progress} ⏱️ 等待 ${delay}ms 后继续...`)
            await new Promise(r => setTimeout(r, delay))
          }
        } catch (e) {
          console.error(`  ${progress} ❌ 分析失败: ${e.message}`)
        }
      }

    } catch (err) {
      failed++
      console.error(`  ${progress} ERROR: ${repo.name}: ${err.message}`)
    }

    // 显示整体进度
    if (doAnalyze && (i + 1) % 5 === 0) {
      const percent = Math.floor(((i + 1) / repos.length) * 100)
      console.log(`  📊 整体进度: ${percent}% (${i + 1}/${repos.length} 仓库)`)
    }
  }
  
  console.log('')
  console.log(`✓ 处理完成: 成功 ${success}, 失败 ${failed}`)
  if (doAnalyze) {
    console.log(`✓ AI 分析完成: ${analyzed} 个仓库${skipped > 0 ? `，跳过 ${skipped} 个（近期已分析）` : ''}`)
  }
  
  // 6. 生成报告（dry-run 已提前 return）
  const reposList = await storage.getAllRepos()
  reportGen.generate(reposList)
  console.log('✓ 报告生成完成')
  
  // 7. 导出 JSON
  await storage.exportJson(config.output.json)
  console.log(`✓ JSON 导出完成: ${config.output.json}`)
  
  storage.close()
  
  console.log('')
  console.log('='.repeat(60))
  console.log('处理完成!')
  console.log('='.repeat(60))
  
  if (doAnalyze) {
    console.log(`\n📁 AI 分析报告位置: ${config.output.repoDocs}`)
  }
}

main().catch(err => {
  console.error('处理失败:', err)
  process.exit(1)
})
