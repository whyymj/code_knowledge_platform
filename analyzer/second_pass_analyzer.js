#!/usr/bin/env node
/**
 * 二轮分析 - 按维度调用 LLM 生成专题报告
 */

const LLMClient = require('../llm/client')

const DIMENSION_PROMPTS = {
  flow: {
    system: `你是一位资深架构师，擅长梳理代码调用链和业务流程。

任务：基于以下项目分析文档，梳理 2-3 个核心业务流程的跨文件调用链。优先从「业务索引」和「上下游调用」中提取调用关系。

输出格式（严格遵循）：
## 流程 1: [流程名称]
- **业务描述**：一句话说明该流程的业务目的
- **调用链**：\`文件A\` (行X) → \`文件B\` (行Y) → \`文件C\` (行Z)
- **关键节点**：每个节点的职责说明

## 流程 2: ...

## 流程 3: ...（如有）

约束：仅使用文档中出现的文件路径和行号，不要编造。若信息不足，标注「根据现有文档暂无法判断」。`,
    outputFile: '03-flow-analysis.md'
  },
  risk: {
    system: `你是一位安全与质量专家，擅长识别代码中的潜在风险与遗漏。

任务：基于以下项目分析文档，识别潜在风险。重点关注：用户输入校验、异常处理、边界条件、依赖安全。

输出格式（严格遵循）：
## 安全风险
| 风险描述 | 文件 | 行号 | 建议 |
|----------|------|------|------|

## 异常处理遗漏
| 场景 | 涉及文件 | 建议 |
|------|----------|------|

## 边界与健壮性
| 问题 | 位置 | 建议 |
|------|------|------|

约束：每个分类至少 1 条；若无发现可写「未发现明显问题」；仅引用文档中的路径和行号。`,
    outputFile: '04-risk-analysis.md'
  },
  optimization: {
    system: `你是一位代码重构与性能优化专家。

任务：基于以下项目分析文档，给出可落地的优化建议。按优先级排序。

输出格式（严格遵循）：
## 可维护性
| 建议 | 涉及文件 | 优先级 |
|------|----------|--------|

## 性能
| 建议 | 涉及文件 | 优先级 |
|------|----------|--------|

## 代码质量
| 建议 | 涉及文件 | 优先级 |
|------|----------|--------|

约束：优先级为 高/中/低；每个分类至少 1 条；仅引用文档中的路径。`,
    outputFile: '05-optimization.md'
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

class SecondPassAnalyzer {
  constructor(options = {}) {
    this.llm = (options.llm && typeof options.llm.chatWithSystem === 'function')
      ? options.llm
      : new LLMClient(options.llm || {})
    this.dimensions = options.dimensions || ['flow', 'risk', 'optimization']
    this.retryOnFail = options.retryOnFail ?? 1
    this.retryDelayMs = options.retryDelayMs ?? 1000
    this.retryMaxDelayMs = options.retryMaxDelayMs ?? 10000
  }

  /**
   * 分析单个维度
   * @param {string} dimension - flow | risk | optimization
   * @param {string} context - 上下文字符串
   * @param {string} repoName - 仓库名
   * @returns {Promise<string>} 生成的 Markdown 内容
   */
  async analyzeDimension(dimension, context, repoName) {
    const config = DIMENSION_PROMPTS[dimension]
    if (!config) {
      throw new Error(`Unknown dimension: ${dimension}`)
    }

    const userMsg = `项目名称: ${repoName}

以下为首轮分析文档摘要，请基于此进行深度分析：

---
${context}
---

请按上述格式输出分析结果。`

    let lastError
    for (let attempt = 0; attempt <= this.retryOnFail; attempt++) {
      try {
        const result = await this.llm.chatWithSystem(config.system, userMsg, { max_tokens: 4000 })
        return this._normalizeOutput(result, dimension, repoName)
      } catch (e) {
        lastError = e
        if (attempt < this.retryOnFail) {
          const delay = Math.min(
            this.retryDelayMs * Math.pow(2, attempt),
            this.retryMaxDelayMs
          )
          await sleep(delay)
        }
      }
    }
    return this._fallbackContent(dimension, repoName, lastError?.message || 'Unknown error')
  }

  /**
   * 分析所有配置的维度（单维度失败不中断，继续其他维度）
   * @param {string} context - 上下文字符串
   * @param {string} repoName - 仓库名
   * @returns {Promise<{ results: object, failed: string[] }>}
   */
  async analyzeAll(context, repoName) {
    const results = {}
    const failed = []
    const toRun = this.dimensions.filter(d => DIMENSION_PROMPTS[d])

    for (const dim of toRun) {
      try {
        const content = await this.analyzeDimension(dim, context, repoName)
        results[dim] = content
        if (content && content.includes('分析失败:')) {
          failed.push(dim)
        }
      } catch (e) {
        results[dim] = this._fallbackContent(dim, repoName, e.message)
        failed.push(dim)
      }
    }
    return { results, failed }
  }

  getOutputFile(dimension) {
    return DIMENSION_PROMPTS[dimension]?.outputFile || null
  }

  _normalizeOutput(raw, dimension, repoName) {
    let content = (raw || '').trim()
    if (!content) return this._fallbackContent(dimension, repoName, 'Empty response')
    if (!content.startsWith('#')) {
      content = `# ${repoName} - ${this._dimensionTitle(dimension)}\n\n${content}`
    }
    return content
  }

  _dimensionTitle(dimension) {
    const titles = { flow: '跨文件流程分析', risk: '风险分析', optimization: '优化建议' }
    return titles[dimension] || dimension
  }

  _fallbackContent(dimension, repoName, errorMsg) {
    return `# ${repoName} - ${this._dimensionTitle(dimension)}

> 分析失败: ${errorMsg}

请检查首轮报告是否完整，或稍后重试。`
  }
}

module.exports = SecondPassAnalyzer
module.exports.DIMENSION_PROMPTS = DIMENSION_PROMPTS
