/**
 * 从二轮报告 (03/04/05) 提取摘要，用于 README 快速概览
 */

const fs = require('fs')
const path = require('path')

const MAX_FLOWS = 3
const MAX_RISKS = 3
const MAX_OPTIMIZATIONS = 3

function parseFlowReport(filePath) {
  if (!fs.existsSync(filePath)) return []
  const content = fs.readFileSync(filePath, 'utf8')
  const flows = []
  const regex = /##\s*流程\s*\d+:\s*([^\n]+)\n-?\s*\*\*业务描述\*\*[：:]\s*([^\n]+)/g
  let m
  while ((m = regex.exec(content)) !== null && flows.length < MAX_FLOWS) {
    flows.push({ title: m[1].trim(), desc: m[2].trim() })
  }
  return flows
}

function parseRiskReport(filePath) {
  if (!fs.existsSync(filePath)) return []
  const content = fs.readFileSync(filePath, 'utf8')
  const risks = []
  const tableMatch = content.match(/\|\s*风险描述\s*\|[^\n]+\n([\s\S]*?)(?=\n\n##|\n\n\*\*|$)/i)
  if (tableMatch) {
    const rows = tableMatch[1].trim().split('\n').filter(r => r.includes('|'))
    for (let i = 0; i < Math.min(rows.length, MAX_RISKS); i++) {
      const cells = rows[i].split('|').map(c => c.trim()).filter(Boolean)
      if (cells.length >= 1 && !cells[0].match(/^-+$/)) {
        risks.push(cells[0])
      }
    }
  }
  return risks
}

function parseOptimizationReport(filePath) {
  if (!fs.existsSync(filePath)) return []
  const content = fs.readFileSync(filePath, 'utf8')
  const opts = []
  const tableMatch = content.match(/\|\s*建议\s*\|[^\n]+\n([\s\S]*?)(?=\n\n##|\n\n---|$)/i)
  if (tableMatch) {
    const rows = tableMatch[1].trim().split('\n').filter(r => r.includes('|'))
    for (let i = 0; i < Math.min(rows.length, MAX_OPTIMIZATIONS); i++) {
      const cells = rows[i].split('|').map(c => c.trim()).filter(Boolean)
      if (cells.length >= 1 && !cells[0].match(/^-+$/) && cells[cells.length - 1] === '高') {
        opts.push(cells[0])
      }
    }
    if (opts.length === 0) {
      for (let i = 0; i < Math.min(rows.length, MAX_OPTIMIZATIONS); i++) {
        const cells = rows[i].split('|').map(c => c.trim()).filter(Boolean)
        if (cells.length >= 1 && !cells[0].match(/^-+$/)) opts.push(cells[0])
      }
    }
  }
  return opts
}

function summarize(reportDir) {
  const flowPath = path.join(reportDir, '03-flow-analysis.md')
  const riskPath = path.join(reportDir, '04-risk-analysis.md')
  const optPath = path.join(reportDir, '05-optimization.md')

  return {
    flows: parseFlowReport(flowPath),
    risks: parseRiskReport(riskPath),
    optimizations: parseOptimizationReport(optPath)
  }
}

function generateSummaryBlock(summary) {
  const lines = []
  if (summary.flows.length > 0) {
    lines.push('### 核心流程')
    summary.flows.forEach(f => lines.push(`- **${f.title}**：${f.desc}`))
    lines.push('')
  }
  if (summary.risks.length > 0) {
    lines.push('### 主要风险')
    summary.risks.forEach(r => lines.push(`- ${r}`))
    lines.push('')
  }
  if (summary.optimizations.length > 0) {
    lines.push('### 优先优化')
    summary.optimizations.forEach(o => lines.push(`- ${o}`))
    lines.push('')
  }
  if (lines.length === 0) return ''
  return '## 快速概览\n\n' + lines.join('\n') + '\n---\n\n'
}

function updateReadmeWithSummary(reportDir) {
  const readmePath = path.join(reportDir, 'README.md')
  if (!fs.existsSync(readmePath)) return false

  const summary = summarize(reportDir)
  const block = generateSummaryBlock(summary)
  if (!block) return false

  let content = fs.readFileSync(readmePath, 'utf8')
  const marker = '本报告已拆分为多个文件'
  if (!content.includes(marker)) return false

  if (content.includes('## 快速概览')) return false

  content = content.replace(marker, block + marker)
  fs.writeFileSync(readmePath, content, 'utf8')
  return true
}

module.exports = {
  summarize,
  generateSummaryBlock,
  updateReadmeWithSummary
}
