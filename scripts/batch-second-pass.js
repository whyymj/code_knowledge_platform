#!/usr/bin/env node
/**
 * 批量二轮分析
 * 对已有首轮报告的仓库执行二轮分析
 *
 * 用法:
 *   node scripts/batch-second-pass.js --all                    # 处理所有待二轮仓库
 *   node scripts/batch-second-pass.js --repo comp_area,xxx     # 指定仓库
 *   node scripts/batch-second-pass.js --dry-run                # 仅列出待处理仓库
 */

const path = require('path')
const fs = require('fs')
const config = require('../config')
const RepoAgent = require('../analyzer/repo_agent')

const delayBetweenRepos = config.batch?.delayBetweenRepos ?? 1000
const skipRecentHours = config.batch?.skipRecentHours ?? 0

function wasRecentlyAnalyzed(reportDir) {
  if (skipRecentHours <= 0 || force) return false
  const markerPath = path.join(reportDir, '.last-analyzed')
  if (!fs.existsSync(markerPath)) return false
  try {
    const ts = fs.readFileSync(markerPath, 'utf8').trim()
    const last = new Date(ts).getTime()
    const cutoff = Date.now() - skipRecentHours * 60 * 60 * 1000
    return last > cutoff
  } catch {
    return false
  }
}

const args = process.argv.slice(2)
const isDryRun = args.includes('--dry-run') || args.includes('-n')
const isAll = args.includes('--all') || args.includes('-a')
const force = args.includes('--force') || args.includes('-f')
const repoArg = args.find(a => a.startsWith('--repo=')) || (args.includes('-r') ? '-r' : null)
const dimArg = args.find(a => a.startsWith('--dimensions=')) || args.find(a => a === '-d')

const repoDocsDir = config.output.repoDocs

function parseRepos() {
  if (repoArg) {
    const val = repoArg.includes('=') ? repoArg.split('=')[1] : (args[args.indexOf(repoArg) + 1])
    return val ? val.split(',').map(s => s.trim()).filter(Boolean) : []
  }
  return null
}

function parseDimensions() {
  if (dimArg) {
    const val = dimArg.includes('=') ? dimArg.split('=')[1] : args[args.indexOf(dimArg) + 1]
    return val ? val.split(',').map(s => s.trim()).filter(Boolean) : null
  }
  return null
}

function findReposNeedingSecondPass() {
  if (!fs.existsSync(repoDocsDir)) return []
  const entries = fs.readdirSync(repoDocsDir, { withFileTypes: true })
  const repos = []
  for (const e of entries) {
    if (!e.isDirectory()) continue
    const dir = path.join(repoDocsDir, e.name)
    const hasOverview = fs.existsSync(path.join(dir, '00-overview.md'))
    const hasFlow = fs.existsSync(path.join(dir, '03-flow-analysis.md'))
    if (hasOverview && !hasFlow) {
      repos.push(e.name)
    }
  }
  return repos
}

function getReposToProcess() {
  const explicit = parseRepos()
  if (explicit && explicit.length) return explicit
  return findReposNeedingSecondPass()
}

async function main() {
  console.log('='.repeat(60))
  console.log('批量二轮分析')
  console.log('='.repeat(60))
  console.log(`报告目录: ${repoDocsDir}`)
  console.log('')

  const reposToProcess = getReposToProcess()
  if (!reposToProcess.length) {
    console.log('无待处理仓库（需有 00-overview.md 且无 03-flow-analysis.md）')
    return
  }

  console.log(`待处理: ${reposToProcess.length} 个仓库`)
  console.log(`  ${reposToProcess.join(', ')}`)
  console.log('')

  if (isDryRun) {
    console.log('[dry-run] 仅列出，不执行')
    return
  }

  const dimensions = parseDimensions()
  const secondPassConfig = {
    ...config.secondPass,
    enabled: true,
    autoRun: false,
    dimensions: dimensions || config.secondPass.dimensions
  }

    const agent = new RepoAgent({
      outputDir: repoDocsDir,
      analyzer: config.analyzer,
      llm: config.llm,
      secondPass: secondPassConfig,
      batch: config.batch,
      concurrent: 2
    })

  const summary = { success: [], failed: [], total: reposToProcess.length }
  const startTime = Date.now()

  for (let i = 0; i < reposToProcess.length; i++) {
    const repoName = reposToProcess[i]
    const progress = `[${i + 1}/${reposToProcess.length}]`
    const reportDir = path.join(repoDocsDir, repoName)

    if (!fs.existsSync(path.join(reportDir, '00-overview.md'))) {
      console.log(`  ${progress} ${repoName} - 跳过: 无首轮报告`)
      summary.failed.push({ repo: repoName, reason: '无首轮报告' })
      continue
    }

    if (wasRecentlyAnalyzed(reportDir)) {
      console.log(`  ${progress} ${repoName} - 跳过: ${skipRecentHours}h 内已分析`)
      continue
    }

    try {
      const result = await agent.runSecondPass(reportDir, repoName)
      if (result.success) {
        summary.success.push(repoName)
        console.log(`  ${progress} ${repoName} - ✓ 完成`)
      } else {
        summary.failed.push({ repo: repoName, reason: result.reason || '未产出文件' })
        console.log(`  ${progress} ${repoName} - ✗ 失败`)
      }
    } catch (e) {
      summary.failed.push({ repo: repoName, reason: e.message })
      console.log(`  ${progress} ${repoName} - ✗ 异常: ${e.message}`)
    }
    if (i < reposToProcess.length - 1 && delayBetweenRepos > 0) {
      await new Promise(r => setTimeout(r, delayBetweenRepos))
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
  console.log('')
  console.log('='.repeat(60))
  console.log(`完成: 成功 ${summary.success.length}, 失败 ${summary.failed.length}, 耗时 ${elapsed}s`)
  console.log('='.repeat(60))

  const summaryPath = path.join(repoDocsDir, 'batch-second-pass-summary.json')
  fs.writeFileSync(summaryPath, JSON.stringify({ ...summary, elapsed: parseFloat(elapsed), at: new Date().toISOString() }, null, 2), 'utf8')
  console.log(`汇总已保存: ${summaryPath}`)
}

main().catch(e => {
  console.error(e)
  process.exit(1)
})
