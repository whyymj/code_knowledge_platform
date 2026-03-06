const fs = require('fs')
const path = require('path')

/**
 * 分析质量评估器
 */
class QualityEvaluator {
  /**
   * 评估分析结果的质量
   * @param {Object} analysis - 分析结果
   * @param {string} code - 原始代码
   * @returns {Object} 评估结果
   */
  static evaluate(analysis, code) {
    const metrics = {
      // 1. 完整性
      completeness: this.checkCompleteness(analysis),
      
      // 2. 准确性
      accuracy: {
        line_numbers: this.validateLineNumbers(analysis, code),
        function_names: this.validateFunctionNames(analysis, code),
        business_rules: this.validateBusinessRules(analysis, code)
      },
      
      // 3. 实用性
      usefulness: {
        tag_relevance: this.evaluateTagRelevance(analysis.tags, code),
        description_clarity: this.evaluateClarity(analysis.description),
        actionable: this.evaluateActionable(analysis)
      },
      
      // 4. 一致性
      consistency: this.checkInternalConsistency(analysis)
    }
    
    return {
      score: this.calculateOverallScore(metrics),
      metrics,
      recommendations: this.generateRecommendations(metrics)
    }
  }

  /**
   * 检查分析的完整性
   * @param {Object} analysis - 分析结果
   * @returns {number} 完整性分数 (0-1)
   */
  static checkCompleteness(analysis) {
    if (!analysis) return 0
    
    const requiredFields = ['business_tags', 'file_purpose', 'business_responsibility']
    const presentFields = requiredFields.filter(field => analysis[field] && 
      (Array.isArray(analysis[field]) ? analysis[field].length > 0 : analysis[field].length > 0))
    
    return presentFields.length / requiredFields.length
  }

  /**
   * 验证行号标注的准确性
   * @param {Object} analysis - 分析结果
   * @param {string} code - 原始代码
   * @returns {number} 准确性分数 (0-1)
   */
  static validateLineNumbers(analysis, code) {
    if (!analysis || !code) return 0
    
    const lines = code.split('\n')
    let validCount = 0
    let totalCount = 0
    
    // 检查函数行号
    if (analysis.functions && Array.isArray(analysis.functions)) {
      for (const func of analysis.functions) {
        if (func.lines) {
          totalCount++
          const match = func.lines.match(/行 (\d+)(?:-(\d+))?/)
          if (match) {
            const start = parseInt(match[1])
            const end = match[2] ? parseInt(match[2]) : start
            if (start >= 1 && end <= lines.length) {
              validCount++
            }
          }
        }
      }
    }
    
    // 检查业务规则行号
    if (analysis.business_rules && Array.isArray(analysis.business_rules)) {
      for (const rule of analysis.business_rules) {
        if (rule.lines) {
          totalCount++
          const match = rule.lines.match(/行 (\d+)(?:-(\d+))?/)
          if (match) {
            const start = parseInt(match[1])
            const end = match[2] ? parseInt(match[2]) : start
            if (start >= 1 && end <= lines.length) {
              validCount++
            }
          }
        }
      }
    }
    
    return totalCount > 0 ? validCount / totalCount : 1
  }

  /**
   * 验证函数名的准确性
   * @param {Object} analysis - 分析结果
   * @param {string} code - 原始代码
   * @returns {number} 准确性分数 (0-1)
   */
  static validateFunctionNames(analysis, code) {
    if (!analysis || !code) return 0
    
    const functions = analysis.functions || []
    if (functions.length === 0) return 1
    
    let validCount = 0
    for (const func of functions) {
      if (func.name && this.functionExistsInCode(func.name, code)) {
        validCount++
      }
    }
    
    return validCount / functions.length
  }

  /**
   * 检查函数是否在代码中存在
   * @param {string} functionName - 函数名
   * @param {string} code - 代码内容
   * @returns {boolean} 是否存在
   */
  static functionExistsInCode(functionName, code) {
    // 检查 function name()
    if (code.includes(`function ${functionName}`)) return true
    // 检查 const name = () =>
    if (code.includes(`${functionName} = `) && code.includes('=>')) return true
    // 检查方法定义
    if (code.includes(`${functionName}(`) && code.includes('{')) return true
    return false
  }

  /**
   * 验证业务规则的准确性
   * @param {Object} analysis - 分析结果
   * @param {string} code - 原始代码
   * @returns {number} 准确性分数 (0-1)
   */
  static validateBusinessRules(analysis, code) {
    if (!analysis || !code) return 0
    
    const rules = analysis.business_rules || []
    if (rules.length === 0) return 1
    
    let validCount = 0
    for (const rule of rules) {
      if (rule.rule && this.ruleKeywordsInCode(rule.rule, code)) {
        validCount++
      }
    }
    
    return validCount / rules.length
  }

  /**
   * 检查规则关键词是否在代码中存在
   * @param {string} rule - 业务规则描述
   * @param {string} code - 代码内容
   * @returns {boolean} 是否存在相关关键词
   */
  static ruleKeywordsInCode(rule, code) {
    const keywords = rule.toLowerCase().match(/\b[a-zA-Z]+\b/g) || []
    const relevantKeywords = keywords.filter(kw => kw.length > 3)
    
    for (const keyword of relevantKeywords) {
      if (code.toLowerCase().includes(keyword)) {
        return true
      }
    }
    return false
  }

  /**
   * 评估业务标签的相关性
   * @param {Array} tags - 业务标签
   * @param {string} code - 代码内容
   * @returns {number} 相关性分数 (0-1)
   */
  static evaluateTagRelevance(tags, code) {
    if (!tags || !code) return 0
    if (tags.length === 0) return 1
    
    let relevantCount = 0
    for (const tag of tags) {
      if (this.tagRelevantToCode(tag, code)) {
        relevantCount++
      }
    }
    
    return relevantCount / tags.length
  }

  /**
   * 检查标签是否与代码相关
   * @param {string} tag - 业务标签
   * @param {string} code - 代码内容
   * @returns {boolean} 是否相关
   */
  static tagRelevantToCode(tag, code) {
    const tagWords = tag.toLowerCase().split(/\s+/)
    const codeLower = code.toLowerCase()
    
    for (const word of tagWords) {
      if (word.length > 2 && codeLower.includes(word)) {
        return true
      }
    }
    return false
  }

  /**
   * 评估描述的清晰度
   * @param {string} description - 描述文本
   * @returns {number} 清晰度分数 (0-1)
   */
  static evaluateClarity(description) {
    if (!description) return 0
    
    // 检查长度
    if (description.length < 10) return 0.3
    if (description.length > 200) return 0.7
    
    // 检查是否包含具体信息
    const hasSpecificInfo = /\b(?:function|method|component|module|class)\b/i.test(description)
    return hasSpecificInfo ? 0.9 : 0.6
  }

  /**
   * 评估分析结果的可操作性
   * @param {Object} analysis - 分析结果
   * @returns {number} 可操作性分数 (0-1)
   */
  static evaluateActionable(analysis) {
    if (!analysis) return 0
    
    // 检查是否有具体的建议或行动项
    const hasSuggestions = analysis.business_rules?.some(rule => 
      rule.suggestion || rule.action || rule.recommendation
    )
    
    return hasSuggestions ? 0.8 : 0.4
  }

  /**
   * 检查内部一致性
   * @param {Object} analysis - 分析结果
   * @returns {number} 一致性分数 (0-1)
   */
  static checkInternalConsistency(analysis) {
    if (!analysis) return 0
    
    // 检查标签数量是否合理
    const tagCountValid = !analysis.business_tags || 
      (Array.isArray(analysis.business_tags) && analysis.business_tags.length >= 1 && analysis.business_tags.length <= 5)
    
    // 检查函数和规则数量是否匹配
    const hasFunctionsOrRules = (analysis.functions?.length || 0) > 0 || (analysis.business_rules?.length || 0) > 0
    
    return tagCountValid && hasFunctionsOrRules ? 1 : 0.5
  }

  /**
   * 计算总体分数
   * @param {Object} metrics - 各项指标
   * @returns {number} 总体分数 (0-100)
   */
  static calculateOverallScore(metrics) {
    const weights = {
      completeness: 0.2,
      accuracy: 0.3,
      usefulness: 0.3,
      consistency: 0.2
    }
    
    const accuracyScore = (
      metrics.accuracy.line_numbers * 0.4 +
      metrics.accuracy.function_names * 0.3 +
      metrics.accuracy.business_rules * 0.3
    )
    
    const usefulnessScore = (
      metrics.usefulness.tag_relevance * 0.4 +
      metrics.usefulness.description_clarity * 0.3 +
      metrics.usefulness.actionable * 0.3
    )
    
    const overall = (
      metrics.completeness * weights.completeness +
      accuracyScore * weights.accuracy +
      usefulnessScore * weights.usefulness +
      metrics.consistency * weights.consistency
    )
    
    return Math.round(overall * 100)
  }

  /**
   * 生成改进建议
   * @param {Object} metrics - 各项指标
   * @returns {Array} 改进建议列表
   */
  static generateRecommendations(metrics) {
    const recommendations = []
    
    if (metrics.completeness < 0.8) {
      recommendations.push('分析结果不完整，请确保包含所有必需字段')
    }
    
    if (metrics.accuracy.line_numbers < 0.8) {
      recommendations.push('行号标注不准确，请验证行号范围')
    }
    
    if (metrics.usefulness.tag_relevance < 0.7) {
      recommendations.push('业务标签相关性低，请使用更相关的标签')
    }
    
    if (metrics.consistency < 0.8) {
      recommendations.push('分析结果内部不一致，请检查标签数量和内容')
    }
    
    return recommendations
  }
}

module.exports = QualityEvaluator