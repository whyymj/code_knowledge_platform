#!/usr/bin/env node
/**
 * 二轮分析 - 上下文加载器
 * 从首轮报告目录加载并摘要内容，供 LLM 进行深度分析
 */

const fs = require('fs')
const path = require('path')

const DEFAULT_PER_FILE_CHARS = 500
const TRUNCATE_SUFFIX = '\n\n[上下文已截断]'

class SecondPassLoader {
  /**
   * 加载二轮分析所需的上下文字符串
   * @param {string} reportDir - 首轮报告目录，如 output/repo-docs/comp_area
   * @param {object} options - { strategy, maxChars, preferJson }
   * @returns {string} 拼接后的上下文字符串
   */
  loadContext(reportDir, options = {}) {
    const strategy = options.strategy || 'overview+index+sample'
    const maxChars = options.maxChars || 80000
    const preferJson = options.preferJson !== false

    const jsonPath = path.join(reportDir, 'analysis.json')
    const hasJson = preferJson && fs.existsSync(jsonPath)

    let overview = ''
    let indexContent = ''
    let filesContent = ''

    if (hasJson) {
      const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
      overview = data.overview || ''
      indexContent = this._formatBusinessIndex(data.businessIndex)
      filesContent = this._summarizeModules(data.modules, strategy, maxChars)
    } else {
      overview = this._readFile(reportDir, '00-overview.md')
      indexContent = this._readFile(reportDir, '02-business-index.md')
      filesContent = this._summarizeFromFilesMd(reportDir, strategy, maxChars)
    }

    const combined = [overview, indexContent, filesContent]
      .filter(Boolean)
      .join('\n\n---\n\n')

    if (combined.length > maxChars) {
      return combined.slice(0, maxChars - TRUNCATE_SUFFIX.length) + TRUNCATE_SUFFIX
    }
    return combined
  }

  _readFile(dir, filename) {
    const filePath = path.join(dir, filename)
    if (!fs.existsSync(filePath)) return ''
    return fs.readFileSync(filePath, 'utf8')
  }

  _formatBusinessIndex(businessIndex) {
    if (!businessIndex) return ''
    const lines = []
    if (businessIndex.byConcept && businessIndex.byConcept.length) {
      lines.push('## 按业务概念查找')
      for (const { concept, files } of businessIndex.byConcept) {
        lines.push(`- ${concept}: ${files.map(f => f.path).join(', ')}`)
      }
    }
    if (businessIndex.byFile && Object.keys(businessIndex.byFile).length) {
      lines.push('\n## 按文件查业务标签')
      for (const [filePath, info] of Object.entries(businessIndex.byFile)) {
        const tags = (info.tags || []).join('、') || '-'
        lines.push(`- ${filePath}: ${tags}`)
      }
    }
    return lines.join('\n')
  }

  _summarizeModules(modules, strategy, maxChars) {
    if (!modules || !modules.length) return ''
    const perFile = strategy === 'overview+index+sample' ? DEFAULT_PER_FILE_CHARS : 2000
    const maxFiles = Math.max(1, Math.floor(maxChars / perFile))
    const parts = []

    for (let i = 0; i < Math.min(modules.length, maxFiles); i++) {
      const m = modules[i]
      const analysis = (m.fullAnalysis || '').slice(0, perFile)
      parts.push(`### ${m.path}\n${analysis}`)
    }

    return parts.join('\n\n---\n\n')
  }

  _summarizeFromFilesMd(reportDir, strategy, maxChars) {
    const filesPath = path.join(reportDir, '01-files-analysis.md')
    if (!fs.existsSync(filesPath)) return ''

    const content = fs.readFileSync(filesPath, 'utf8')
    const perFile = strategy === 'overview+index+sample' ? DEFAULT_PER_FILE_CHARS : 2000
    const maxFiles = Math.max(1, Math.floor(maxChars / perFile))

    const fileBlocks = content.split(/\n###\s+/).filter(Boolean)
    const parts = []
    for (let i = 0; i < Math.min(fileBlocks.length, maxFiles); i++) {
      parts.push(fileBlocks[i].slice(0, perFile))
    }
    return parts.join('\n\n---\n\n')
  }
}

module.exports = SecondPassLoader
