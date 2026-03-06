#!/usr/bin/env node
/**
 * 分析单个仓库
 * 用法:
 *   node scripts/analyze-one.js <repo_path> [repo_name]           # 首轮 + 二轮（若启用）
 *   node scripts/analyze-one.js <repo_path> [repo_name] --second-pass  # 仅二轮（对已有首轮报告）
 */

const path = require('path')
const config = require('../config')
const RepoAgentModule = require('../analyzer/repo_agent')
const RepoAgent = RepoAgentModule.RepoAgent

const args = process.argv.slice(2)
const posArgs = args.filter(a => !a.startsWith('-'))
const doSecondPassOnly = args.includes('--second-pass') || args.includes('-s')
const skipSecondPass = args.includes('--skip-second-pass') || args.includes('-S')
const force = args.includes('--force') || args.includes('-f')
const incremental = args.includes('--incremental') || args.includes('-i')
const dimIdx = args.findIndex(a => a === '--dimensions' || a === '-d')
const dimensions = dimIdx >= 0 && args[dimIdx + 1]
  ? args[dimIdx + 1].split(',').map(s => s.trim()).filter(Boolean)
  : (args.find(a => a.startsWith('--dimensions='))?.split('=')[1]?.split(',').map(s => s.trim()).filter(Boolean) || null)
const repoPath = posArgs[0] || process.cwd()
const repoName = posArgs[1] || path.basename(repoPath)

async function main() {
  console.log('='.repeat(60))
  console.log(doSecondPassOnly ? '二轮分析（仅）' : '单仓库分析')
  console.log('='.repeat(60))
  console.log(`路径: ${repoPath}`)
  console.log(`名称: ${repoName}`)
  console.log('')

  const secondPass = {
    ...config.secondPass,
    autoRun: !skipSecondPass,
    dimensions: dimensions || config.secondPass.dimensions
  }
  const agent = new RepoAgent({
    outputDir: config.output.repoDocs,
    analyzer: config.analyzer,
    llm: config.llm,
    secondPass,
    batch: config.batch,
    concurrent: 2
  })

  try {
    if (doSecondPassOnly) {
      const reportDir = path.join(config.output.repoDocs, repoName)
      const result = await agent.runSecondPass(reportDir, repoName)
      if (result.success) {
        console.log(`\n📁 二轮报告已保存: ${reportDir}`)
        console.log(`   - ${result.files.join('\n   - ')}`)
      } else {
        console.error('二轮分析未产出文件，请确认首轮报告存在')
        process.exit(1)
      }
    } else {
      const report = await agent.analyze(repoPath, repoName, { force, incremental })
      if (report === null) {
        console.log('\n⏭️ 已跳过（近期已分析）')
        return
      }
      console.log(`\n📁 报告已保存: ${path.join(config.output.repoDocs, repoName)}`)
      return report
    }
  } catch (e) {
    console.error('分析失败:', e.message)
    process.exit(1)
  }
}

main()
