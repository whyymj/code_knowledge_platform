const fs = require('fs')
const path = require('path')

/**
 * 代码健康度分析器
 */
class HealthAnalyzer {
  /**
   * 分析代码健康度
   * @param {string} repoPath - 仓库路径
   * @param {Object} analysis - 原始分析结果
   * @returns {Object} 健康度分析结果
   */
  analyze(repoPath, analysis) {
    const health = {
      maintainability: this.analyzeMaintainability(repoPath, analysis),
      testability: this.analyzeTestability(repoPath, analysis),
      performance: this.analyzePerformance(repoPath, analysis)
    }
    
    return {
      overall_score: this.calculateOverallScore(health),
      ...health
    }
  }

  /**
   * 分析可维护性
   * @param {string} repoPath - 仓库路径
   * @param {Object} analysis - 原始分析结果
   * @returns {Object} 可维护性分析
   */
  analyzeMaintainability(repoPath, analysis) {
    const issues = []
    
    // 检查函数长度
    if (analysis.modules) {
      for (const module of analysis.modules) {
        if (module.yamlData?.functions) {
          for (const func of module.yamlData.functions) {
            const lineRange = this.parseLineRange(func.lines)
            if (lineRange && lineRange.end - lineRange.start > 50) {
              issues.push({
                description: `函数 ${func.name} 过长 (${lineRange.end - lineRange.start + 1} 行)`,
                location: `${module.path}:${func.lines}`,
                suggestion: '考虑拆分为更小的函数',
                severity: 'medium'
              })
            }
          }
        }
      }
    }
    
    // 检查注释率
    const commentRate = this.calculateCommentRate(repoPath)
    if (commentRate < 0.2) {
      issues.push({
        description: `注释率过低 (${Math.round(commentRate * 100)}%)`,
        location: '整个仓库',
        suggestion: '增加必要的注释和文档',
        severity: 'low'
      })
    }
    
    return {
      score: this.calculateScore(issues, 100),
      issues
    }
  }

  /**
   * 分析可测试性
   * @param {string} repoPath - 仓库路径
   * @param {Object} analysis - 原始分析结果
   * @returns {Object} 可测试性分析
   */
  analyzeTestability(repoPath, analysis) {
    const issues = []
    
    // 检查依赖注入使用
    if (analysis.modules) {
      for (const module of analysis.modules) {
        if (module.fullAnalysis && module.fullAnalysis.includes('new ')) {
          issues.push({
            description: `模块 ${module.path} 使用直接实例化，不利于测试`,
            location: module.path,
            suggestion: '使用依赖注入模式',
            severity: 'medium'
          })
        }
      }
    }
    
    // 检查纯函数比例
    const pureFunctionRate = this.calculatePureFunctionRate(repoPath)
    if (pureFunctionRate < 0.3) {
      issues.push({
        description: `纯函数比例过低 (${Math.round(pureFunctionRate * 100)}%)`,
        location: '整个仓库',
        suggestion: '增加纯函数的使用，提高可测试性',
        severity: 'medium'
      })
    }
    
    return {
      score: this.calculateScore(issues, 100),
      issues
    }
  }

  /**
   * 分析性能问题
   * @param {string} repoPath - 仓库路径
   * @param {Object} analysis - 原始分析结果
   * @returns {Object} 性能分析
   */
  analyzePerformance(repoPath, analysis) {
    const issues = []
    
    // 检查循环中的API调用
    if (analysis.modules) {
      for (const module of analysis.modules) {
        if (module.fullAnalysis && 
            (module.fullAnalysis.includes('for') || module.fullAnalysis.includes('while')) &&
            (module.fullAnalysis.includes('axios') || module.fullAnalysis.includes('fetch'))) {
          issues.push({
            description: `模块 ${module.path} 可能在循环中调用API`,
            location: module.path,
            suggestion: '将API调用移出循环，批量处理',
            severity: 'high'
          })
        }
      }
    }
    
    // 检查大对象创建
    if (analysis.modules) {
      for (const module of analysis.modules) {
        if (module.fullAnalysis && module.fullAnalysis.includes('new Object(')) {
          issues.push({
            description: `模块 ${module.path} 频繁创建大对象`,
            location: module.path,
            suggestion: '考虑对象池或复用对象',
            severity: 'medium'
          })
        }
      }
    }
    
    return {
      score: this.calculateScore(issues, 100),
      issues
    }
  }

  /**
   * 解析行号范围
   * @param {string} lineSpec - 行号规范 (如 "行 15-42" 或 "行 25")
   * @returns {Object|null} { start, end } 或 null
   */
  parseLineRange(lineSpec) {
    if (!lineSpec) return null
    
    const match = lineSpec.match(/行 (\d+)(?:-(\d+))?/)
    if (match) {
      const start = parseInt(match[1])
      const end = match[2] ? parseInt(match[2]) : start
      return { start, end }
    }
    return null
  }

  /**
   * 计算注释率
   * @param {string} repoPath - 仓库路径
   * @returns {number} 注释率 (0-1)
   */
  calculateCommentRate(repoPath) {
    let totalLines = 0
    let commentLines = 0
    
    const scan = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          if (entry.name.startsWith('.') || ['node_modules', '.git'].includes(entry.name)) continue
          
          const fullPath = path.join(dir, entry.name)
          
          if (entry.isDirectory()) {
            scan(fullPath)
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            if (['.js', '.jsx', '.ts', '.tsx'].includes(ext)) {
              const content = fs.readFileSync(fullPath, 'utf8')
              const lines = content.split('\n')
              totalLines += lines.length
              
              for (const line of lines) {
                const trimmed = line.trim()
                if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
                  commentLines++
                }
              }
            }
          }
        }
      } catch (e) {
        // 忽略读取错误
      }
    }
    
    scan(repoPath)
    return totalLines > 0 ? commentLines / totalLines : 0
  }

  /**
   * 计算纯函数比例
   * @param {string} repoPath - 仓库路径
   * @returns {number} 纯函数比例 (0-1)
   */
  calculatePureFunctionRate(repoPath) {
    let totalFunctions = 0
    let pureFunctions = 0
    
    const scan = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          if (entry.name.startsWith('.') || ['node_modules', '.git'].includes(entry.name)) continue
          
          const fullPath = path.join(dir, entry.name)
          
          if (entry.isDirectory()) {
            scan(fullPath)
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            if (['.js', '.jsx', '.ts', '.tsx'].includes(ext)) {
              const content = fs.readFileSync(fullPath, 'utf8')
              const functions = this.extractFunctions(content)
              totalFunctions += functions.length
              
              for (const func of functions) {
                if (this.isPureFunction(func.body, content)) {
                  pureFunctions++
                }
              }
            }
          }
        }
      } catch (e) {
        // 忽略读取错误
      }
    }
    
    scan(repoPath)
    return totalFunctions > 0 ? pureFunctions / totalFunctions : 0
  }

  /**
   * 提取函数
   * @param {string} code - 代码内容
   * @returns {Array} 函数列表
   */
  extractFunctions(code) {
    const functions = []
    const lines = code.split('\n')
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (line.startsWith('function ') || 
          line.includes('=>') || 
          line.match(/^[a-zA-Z_$][a-zA-Z0-9_$]*\s*\([^)]*\)\s*{/)) {
        
        // 找到函数体结束位置
        let braceCount = 0
        let j = i
        while (j < lines.length) {
          const currentLine = lines[j]
          braceCount += (currentLine.match(/{/g) || []).length
          braceCount -= (currentLine.match(/}/g) || []).length
          
          if (braceCount === 0) {
            break
          }
          j++
        }
        
        functions.push({
          name: this.extractFunctionName(line),
          body: lines.slice(i, j + 1).join('\n')
        })
        i = j
      }
    }
    
    return functions
  }

  /**
   * 判断是否为纯函数
   * @param {string} funcBody - 函数体
   * @param {string} fullCode - 完整代码
   * @returns {boolean} 是否为纯函数
   */
  isPureFunction(funcBody, fullCode) {
    // 纯函数不应该有副作用
    const sideEffects = [
      'console.',
      'document.',
      'window.',
      'localStorage',
      'sessionStorage',
      'fetch(',
      'axios.',
      'new Date(',
      'Math.random()'
    ]
    
    for (const effect of sideEffects) {
      if (funcBody.includes(effect)) {
        return false
      }
    }
    
    // 纯函数不应该修改外部状态
    if (funcBody.includes('=') && !funcBody.includes('const ') && !funcBody.includes('let ')) {
      return false
    }
    
    return true
  }

  /**
   * 提取函数名
   * @param {string} signature - 函数签名
   * @returns {string} 函数名
   */
  extractFunctionName(signature) {
    const funcMatch = signature.match(/function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/)
    if (funcMatch) return funcMatch[1]
    
    const arrowMatch = signature.match(/([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*\([^)]*\)\s*=>/)
    if (arrowMatch) return arrowMatch[1]
    
    const methodMatch = signature.match(/^([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\([^)]*\)\s*{/)
    if (methodMatch) return methodMatch[1]
    
    return 'anonymous'
  }

  /**
   * 根据问题计算分数
   * @param {Array} issues - 问题列表
   * @param {number} baseScore - 基础分数
   * @returns {number} 计算后的分数
   */
  calculateScore(issues, baseScore) {
    let score = baseScore
    
    for (const issue of issues) {
      if (issue.severity === 'high') {
        score -= 10
      } else if (issue.severity === 'medium') {
        score -= 5
      } else if (issue.severity === 'low') {
        score -= 2
      }
    }
    
    return Math.max(0, Math.min(100, score))
  }

  /**
   * 计算总体健康度分数
   * @param {Object} health - 健康度分析结果
   * @returns {number} 总体分数
   */
  calculateOverallScore(health) {
    const weights = {
      maintainability: 0.4,
      testability: 0.3,
      performance: 0.3
    }
    
    const overall = (
      health.maintainability.score * weights.maintainability +
      health.testability.score * weights.testability +
      health.performance.score * weights.performance
    )
    
    return Math.round(overall)
  }

  /**
   * 生成健康度报告
   * @param {Object} healthAnalysis - 健康度分析结果
   * @param {string} repoName - 仓库名称
   * @returns {string} Markdown格式的健康度报告
   */
  generateReport(healthAnalysis, repoName) {
    const createdAt = new Date().toISOString()
    
    let md = `# ${repoName} - 代码健康度分析\n\n`
    md += `> 创建时间: ${createdAt}\n\n`
    md += `## 总体健康度评分\n\n`
    md += `**${healthAnalysis.overall_score}/100**\n\n`
    
    md += `## 可维护性 (${healthAnalysis.maintainability.score}/100)\n\n`
    if (healthAnalysis.maintainability.issues.length > 0) {
      md += '| 问题描述 | 位置 | 建议 |\n'
      md += '|----------|------|------|\n'
      for (const issue of healthAnalysis.maintainability.issues) {
        md += `| ${issue.description} | \`${issue.location}\` | ${issue.suggestion} |\n`
      }
    } else {
      md += '✅ 无发现可维护性问题\n\n'
    }
    
    md += `\n## 可测试性 (${healthAnalysis.testability.score}/100)\n\n`
    if (healthAnalysis.testability.issues.length > 0) {
      md += '| 问题描述 | 位置 | 建议 |\n'
      md += '|----------|------|------|\n'
      for (const issue of healthAnalysis.testability.issues) {
        md += `| ${issue.description} | \`${issue.location}\` | ${issue.suggestion} |\n`
      }
    } else {
      md += '✅ 无发现可测试性问题\n\n'
    }
    
    md += `\n## 性能 (${healthAnalysis.performance.score}/100)\n\n`
    if (healthAnalysis.performance.issues.length > 0) {
      md += '| 问题描述 | 位置 | 建议 |\n'
      md += '|----------|------|------|\n'
      for (const issue of healthAnalysis.performance.issues) {
        md += `| ${issue.description} | \`${issue.location}\` | ${issue.suggestion} |\n`
      }
    } else {
      md += '✅ 无发现性能问题\n\n'
    }
    
    md += '\n---\n\n*本报告由 AI 代码分析 Agent 自动生成*'
    
    return md
  }
}

module.exports = HealthAnalyzer