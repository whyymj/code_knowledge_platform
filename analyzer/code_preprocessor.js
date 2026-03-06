const fs = require('fs')
const path = require('path')

/**
 * 代码预处理器 - 优化代码内容以减少Token使用
 */
class CodePreprocessor {
  constructor(options = {}) {
    this.maxTokens = options.maxTokens || 2000
    this.keepComments = options.keepComments !== false
    this.preserveStructure = options.preserveStructure !== false
  }

  /**
   * 压缩代码内容
   * @param {string} code - 原始代码
   * @param {Object} options - 预处理选项
   * @returns {string} 压缩后的代码
   */
  compress(code, options = {}) {
    const { maxTokens = this.maxTokens, keepComments = this.keepComments } = options
    
    // 1. 移除注释（如果需要）
    let processed = keepComments ? code : this.removeComments(code)
    
    // 2. 标准化缩进
    processed = this.normalizeIndent(processed)
    
    // 3. 如果仍然超过限制，进行智能采样
    if (this.estimateTokens(processed) > maxTokens) {
      processed = this.sampleLongBlocks(processed, maxTokens)
    }
    
    return processed
  }

  /**
   * 移除代码中的注释
   * @param {string} code - 代码内容
   * @returns {string} 无注释的代码
   */
  removeComments(code) {
    // 移除单行注释
    let result = code.replace(/\/\/.*$/gm, '')
    // 移除多行注释
    result = result.replace(/\/\*[\s\S]*?\*\//g, '')
    return result
  }

  /**
   * 标准化缩进（统一为2空格）
   * @param {string} code - 代码内容
   * @returns {string} 标准化缩进的代码
   */
  normalizeIndent(code) {
    // 将制表符替换为2个空格
    let result = code.replace(/\t/g, '  ')
    // 移除多余的空行
    result = result.replace(/\n\s*\n\s*\n/g, '\n\n')
    return result
  }

  /**
   * 估算token数量（粗略估算）
   * @param {string} content - 内容
   * @returns {number} 估算的token数
   */
  estimateTokens(content) {
    // 粗略估算：1 token ≈ 4 字符
    return Math.ceil(content.length / 4)
  }

  /**
   * 智能采样长代码块
   * @param {string} code - 代码内容
   * @param {number} maxTokens - 最大token数
   * @returns {string} 采样后的代码
   */
  sampleLongBlocks(code, maxTokens) {
    const lines = code.split('\n')
    const maxLines = Math.floor(maxTokens * 4 / 50) // 估算每行50字符
    
    if (lines.length <= maxLines) {
      return code
    }
    
    // 保留头尾，中间采样
    const keepStart = Math.floor(maxLines * 0.3)
    const keepEnd = Math.floor(maxLines * 0.2)
    const sampleMiddle = maxLines - keepStart - keepEnd
    
    const sampled = [
      ...lines.slice(0, keepStart),
      `// ... 省略 ${lines.length - keepStart - keepEnd} 行 ...`,
      ...this.sampleLines(lines.slice(keepStart, -keepEnd), sampleMiddle),
      ...lines.slice(-keepEnd)
    ]
    
    return sampled.join('\n')
  }

  /**
   * 从中间部分采样指定行数
   * @param {Array} lines - 行数组
   * @param {number} count - 采样行数
   * @returns {Array} 采样后的行
   */
  sampleLines(lines, count) {
    if (lines.length <= count) {
      return lines
    }
    
    // 均匀采样
    const step = Math.floor(lines.length / count)
    const sampled = []
    for (let i = 0; i < count && i * step < lines.length; i++) {
      sampled.push(lines[i * step])
    }
    return sampled
  }

  /**
   * 提取代码结构（函数、类定义等）
   * @param {string} code - 代码内容
   * @returns {Object} 代码结构
   */
  extractStructure(code) {
    const structure = {
      imports: this.extractImports(code),
      exports: this.extractExports(code),
      functions: this.extractFunctions(code),
      classes: this.extractClasses(code)
    }
    return structure
  }

  /**
   * 提取import语句
   * @param {string} code - 代码内容
   * @returns {Array} import语句列表
   */
  extractImports(code) {
    const imports = []
    const lines = code.split('\n')
    for (const line of lines) {
      if (line.trim().startsWith('import ') || line.trim().includes('require(')) {
        imports.push(line.trim())
      }
    }
    return imports
  }

  /**
   * 提取export语句
   * @param {string} code - 代码内容
   * @returns {Array} export语句列表
   */
  extractExports(code) {
    const exports = []
    const lines = code.split('\n')
    for (const line of lines) {
      if (line.trim().startsWith('export ') || line.trim().includes('module.exports')) {
        exports.push(line.trim())
      }
    }
    return exports
  }

  /**
   * 提取函数定义
   * @param {string} code - 代码内容
   * @returns {Array} 函数定义列表
   */
  extractFunctions(code) {
    const functions = []
    const lines = code.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (line.startsWith('function ') || 
          line.includes('=>') || 
          line.match(/^[a-zA-Z_$][a-zA-Z0-9_$]*\s*\([^)]*\)\s*{/)) {
        functions.push({
          name: this.extractFunctionName(line),
          line: i + 1,
          signature: line
        })
      }
    }
    return functions
  }

  /**
   * 提取类定义
   * @param {string} code - 代码内容
   * @returns {Array} 类定义列表
   */
  extractClasses(code) {
    const classes = []
    const lines = code.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (line.startsWith('class ')) {
        classes.push({
          name: this.extractClassName(line),
          line: i + 1,
          signature: line
        })
      }
    }
    return classes
  }

  /**
   * 从函数签名中提取函数名
   * @param {string} signature - 函数签名
   * @returns {string} 函数名
   */
  extractFunctionName(signature) {
    // 处理 function name() {...}
    const funcMatch = signature.match(/function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/)
    if (funcMatch) return funcMatch[1]
    
    // 处理 const name = (...) => {...}
    const arrowMatch = signature.match(/([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*\([^)]*\)\s*=>/)
    if (arrowMatch) return arrowMatch[1]
    
    // 处理 name(...) {...}
    const methodMatch = signature.match(/^([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\([^)]*\)\s*{/)
    if (methodMatch) return methodMatch[1]
    
    return 'anonymous'
  }

  /**
   * 从类签名中提取类名
   * @param {string} signature - 类签名
   * @returns {string} 类名
   */
  extractClassName(signature) {
    const match = signature.match(/class\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/)
    return match ? match[1] : 'anonymous'
  }
}

module.exports = CodePreprocessor