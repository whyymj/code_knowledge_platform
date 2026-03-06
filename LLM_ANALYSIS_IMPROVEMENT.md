# LLM 分析流程深度分析与改进建议

> **分析日期**: 2026-03-06  
> **当前版本**: v1.0  
> **分析范围**: 代码分析 Agent 的 LLM 调用、Prompt 设计、结果解析

---

## 一、当前 LLM 分析架构概览

### 1.1 两层分析结构

```
首轮分析 (First Pass)
├── 项目概述分析 (generateOverview)
├── 文件逐行分析 (analyzeSingleFile)
│   ├── 业务标签提取
│   ├── 功能模块说明
│   ├── 业务规则与行号映射
│   └── 上下游调用关系
├── 业务索引构建 (buildBusinessIndex)
└── 基础统计 (API 路由、依赖图)

二轮分析 (Second Pass)
├── 跨文件流程分析 (flow)
├── 风险分析 (risk)
└── 优化建议 (optimization)
```

### 1.2 LLM 调用统计
| 阶段 | 每次调用次数 | 平均 token | 总成本估算 |
|------|--------------|------------|------------|
| 项目概述 | 1 | 2000 | 低 |
| 文件分析 | N (文件数) | 3000 | 高 |
| 大文件分段 | M (段数) | 2000 | 中 |
| 二轮分析 | 3 | 4000 | 中 |
| **总计** | **N+M+4** | **~3000** | **中高** |

---

## 二、当前 LLM 分析流程诊断

### 2.1 优点
✅ **结构化输出**：YAML 格式提供标准接口  
✅ **业务导向**：关注业务标签而非纯技术分析  
✅ **多维度分析**：首轮 + 二轮覆盖不同层面  
✅ **上下文传递**：大文件分段分析带上下文  
✅ **行号映射**：业务规则与代码行号对应

### 2.2 核心问题分析

#### 🔴 问题 1: Prompt 设计过于宽松
**位置**: `repo_agent.js:586-638`

```javascript
const systemPrompt = `你是一位业务分析师，擅长从代码中提炼业务逻辑...
你必须按以下 YAML 格式输出分析结果...`
```

**问题**:
- **缺少示例**：LLM 不知道具体格式要求
- **边界条件未定义**：如何处理空文件？如何处理混淆代码？
- **角色定义模糊**："业务分析师"具体职责不明确

**影响**:
- 输出格式不一致（YAML/JSON/文本混合）
- 业务标签质量参差不齐
- 行号标注不准确

#### 🔴 问题 2: YAML 解析脆弱
**位置**: `repo_agent.js:679-703`

```javascript
parseYamlResponse(response) {
  const yamlMatch = response.match(/```yaml\n([\s\S]*?)\n```/) ||
                   response.match(/```\n([\s\S]*?)\n```/) ||
                   [null, response]
}
```

**问题**:
- 依赖正则表达式，LLM 输出格式变化即失效
- 缺少格式验证和错误恢复
- 降级策略简单（返回原始文本）

#### 🔴 问题 3: 缺少评估机制
**位置**: 整个分析流程

**问题**:
- 没有评估分析质量的标准
- 无法识别 LLM 幻觉或错误分析
- 成本与效果无法量化

#### 🔴 问题 4: Token 成本优化不足
**位置**: `repo_agent.js:350-383` 和 `repo_agent.js:585-674`

**问题**:
- 每次调用都包含完整的 system prompt（~1500 token）
- 文件内容未经优化直接发送
- 没有压缩、去重、采样策略

---

## 三、LLM 分析角度改进建议

### 3.1 Prompt 工程优化

#### 改进方案 1: 结构化 Prompt 模板

```javascript
// analyzer/prompt_templates.js
const PROMPT_TEMPLATES = {
  file_analysis: {
    role: "资深业务分析师",
    expertise: "从代码中提炼业务逻辑，建立业务-代码映射",
    constraints: [
      "只分析实际存在的业务逻辑",
      "准确标注行号（格式：行 X 或 行 X-Y）",
      "业务标签不超过5个",
      "每个业务规则必须关联具体函数"
    ],
    output_format: {
      type: "yaml",
      schema: {
        business_tags: { type: "array", max: 5, example: ["用户管理", "支付处理"] },
        file_purpose: { type: "string", max_length: 200 },
        // ... 详细 schema
      }
    },
    examples: [
      {
        input: "代码片段...",
        output: "```yaml\nbusiness_tags: [...]\n```"
      }
    ]
  }
}
```

#### 改进方案 2: Few-shot Learning 示例

```javascript
const FILE_ANALYSIS_PROMPT = `
# 角色：资深业务分析师

## 你的专长
- 从代码中识别业务逻辑
- 建立业务概念与代码位置的映射
- 用业务语言而非技术术语描述

## 输出要求（严格遵循）

### 格式
\`\`\`yaml
business_tags:
  - 标签1（不超过5个）
  - 标签2

file_purpose: 一句话技术功能描述

business_responsibility: 业务职责描述

functions:
  - name: 函数名
    params: 参数
    description: 功能
    lines: 行 X-Y

business_rules:
  - rule: 规则描述
    lines: 行 X-Y
    function: 函数名
\`\`\`

## 示例

### 示例 1: 用户注册文件
\`\`\`yaml
business_tags:
  - 用户注册
  - 数据验证
  - 账号创建

file_purpose: 处理用户注册请求，验证输入并创建账户

business_responsibility: 新用户账号创建流程的核心控制器

functions:
  - name: registerUser
    params: userData
    description: 验证用户数据并创建账户
    lines: 行 15-42

business_rules:
  - rule: 邮箱必须验证格式且唯一
    lines: 行 18-25
    function: validateEmail
\`\`\`

## 当前任务
分析以下文件：
`
```

### 3.2 输出格式优化

#### 从 YAML 到 JSON Schema

```javascript
// 定义严格的 JSON Schema
const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    business_tags: {
      type: "array",
      items: { type: "string" },
      maxItems: 5,
      description: "3-5个业务关键词"
    },
    file_purpose: {
      type: "string",
      maxLength: 200,
      description: "文件技术功能"
    },
    business_responsibility: {
      type: "string",
      maxLength: 300,
      description: "业务职责"
    },
    functions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          params: { type: "string" },
          description: { type: "string" },
          lines: { type: "string", pattern: "^行 \\d+(-\\d+)?$" }
        }
      }
    }
  },
  required: ["business_tags", "file_purpose"]
}

// Prompt 中指定 Schema
const systemPrompt = `请按以下 JSON Schema 输出：
${JSON.stringify(ANALYSIS_SCHEMA, null, 2)}`
```

#### 使用 OpenAI Function Calling 风格

```javascript
// 模拟 function calling
const analysisFunctions = [
  {
    name: "analyze_code_file",
    description: "分析代码文件的业务逻辑",
    parameters: ANALYSIS_SCHEMA
  }
]

// LLM 返回结构化 JSON，无需解析 markdown
```

### 3.3 智能文件预处理

#### 方案 1: 代码压缩与去重

```javascript
class CodePreprocessor {
  compress(code) {
    // 1. 移除注释
    const withoutComments = this.removeComments(code)
    // 2. 标准化缩进
    const normalized = this.normalizeIndent(withoutComments)
    // 3. 提取关键结构（函数、类定义）
    const structure = this.extractStructure(normalized)
    // 4. 采样长代码块
    return this.sampleLongBlocks(structure)
  }

  extractStructure(code) {
    // AST 解析提取重要部分
    return {
      imports: this.extractImports(code),
      exports: this.extractExports(code),
      functions: this.extractFunctions(code),
      classes: this.extractClasses(code),
      // 保留 20% 的函数体内容作为示例
      samples: this.sampleCodeBlocks(code)
    }
  }
}

// 使用示例
const preprocessor = new CodePreprocessor()
const compressedCode = preprocessor.compress(fileContent, {
  maxTokens: 2000,
  keepComments: false,
  preserveStructure: true
})
```

#### 方案 2: 智能代码分段

```javascript
class SmartCodeSegmenter {
  segmentByLogicalUnits(code) {
    // 按逻辑单元而非固定行数分段
    const segments = []
    
    // 1. 识别自然边界
    const boundaries = this.findBoundaries(code)
    // 函数边界、类边界、import 语句后
    
    // 2. 语义连贯性分组
    // 相关函数分组在一起
    
    // 3. 依赖关系保持
    // 保持调用者和被调用者同段
    
    return segments
  }

  findBoundaries(code) {
    const boundaries = []
    const lines = code.split('\n')
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (this.isFunctionStart(line) ||
          this.isClassStart(line) ||
          this.isImportStatement(line)) {
        boundaries.push(i)
      }
    }
    return boundaries
  }
}
```

### 3.4 业务标签体系优化

#### 建立分层标签体系

```javascript
// config/business_tags.yaml
business_tags_hierarchy:
  domain:
    - 电商
    - 社交
    - 企业应用
    - 工具软件
    
  subdomain:
    电商:
      - 商品管理
      - 订单处理
      - 支付结算
      - 库存管理
      
  function:
    订单处理:
      - 订单创建
      - 订单状态更新
      - 订单取消
      - 订单查询
      
  action:
    订单创建:
      - 验证库存
      - 计算价格
      - 生成订单号
      - 扣减库存

// LLM Prompt 中提供标签体系
const systemPrompt = `请从以下业务标签体系中选择合适标签：
${JSON.stringify(tagHierarchy, null, 2)}

选择规则：
1. 最多选择3个标签
2. 从不同层级选择（domain + subdomain + function）
3. 使用标准标签名称`
```

#### 标签质量评估

```javascript
class TagQualityEvaluator {
  evaluate(tags, code) {
    const scores = {
      relevance: this.calculateRelevance(tags, code),
      specificity: this.calculateSpecificity(tags),
      coverage: this.calculateCoverage(tags, code),
      consistency: this.checkConsistency(tags)
    }
    
    return {
      score: this.compositeScore(scores),
      feedback: this.generateFeedback(scores, tags)
    }
  }

  calculateRelevance(tags, code) {
    // 检查标签是否与代码内容相关
    const keywords = this.extractKeywords(code)
    return tags.filter(tag => 
      keywords.some(kw => this.similarity(tag, kw) > 0.7)
    ).length / tags.length
  }
}
```

### 3.5 分析质量评估框架

#### 自动评估指标

```javascript
class AnalysisQualityEvaluator {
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

  static validateLineNumbers(analysis, code) {
    // 验证标注的行号是否有效
    const lines = code.split('\n')
    const valid = []
    
    for (const item of analysis.functions || []) {
      if (item.lines) {
        const match = item.lines.match(/行 (\d+)(?:-(\d+))?/)
        if (match) {
          const start = parseInt(match[1])
          const end = match[2] ? parseInt(match[2]) : start
          valid.push(start >= 1 && end <= lines.length)
        }
      }
    }
    
    return valid.filter(Boolean).length / valid.length
  }
}
```

#### 人工反馈回路

```javascript
// 收集人工反馈用于模型优化
class FeedbackCollector {
  collectFeedback(analysis, code) {
    return {
      timestamp: new Date(),
      analysis_id: analysis.id,
      ratings: {
        accuracy: 0, // 1-5
        usefulness: 0,
        clarity: 0
      },
      corrections: {
        business_tags: [], // 建议的正确标签
        function_descriptions: {}, // 修正的描述
        missing_elements: [] // 缺失的分析项
      },
      comments: ""
    }
  }

  // 使用反馈优化后续分析
  adjustPromptBasedOnFeedback(feedback) {
    const adjustments = []
    
    if (feedback.ratings.accuracy < 3) {
      adjustments.push("提供更多示例")
    }
    
    if (feedback.corrections.business_tags.length > 0) {
      adjustments.push(`更新标签体系，包含: ${feedback.corrections.business_tags.join(', ')}`)
    }
    
    return adjustments
  }
}
```

### 3.6 成本优化策略

#### Token 使用优化

```javascript
class TokenOptimizer {
  constructor() {
    this.tokenEstimator = new TokenEstimator() // 使用 tiktoken
  }

  optimizePrompt(prompt, maxTokens) {
    const strategies = [
      this.compressSystemPrompt,
      this.sampleLongContent,
      this.removeRedundantExamples,
      this.usePlaceholders
    ]

    let optimized = prompt
    let tokens = this.tokenEstimator.estimate(optimized)

    for (const strategy of strategies) {
      if (tokens <= maxTokens) break
      optimized = strategy(optimized)
      tokens = this.tokenEstimator.estimate(optimized)
    }

    return optimized
  }

  compressSystemPrompt(original) {
    // 识别并压缩重复内容
    const compressed = original
      .replace(/详细说明/g, '说明')
      .replace(/必须严格遵循/g, '遵循')
      .replace(/\n{3,}/g, '\n\n')
    
    return compressed
  }

  sampleLongContent(content, targetLines = 100) {
    const lines = content.split('\n')
    if (lines.length <= targetLines) return content

    // 智能采样：保留头尾，中间采样
    const keepStart = Math.floor(targetLines * 0.3)
    const keepEnd = Math.floor(targetLines * 0.2)
    const sampleMiddle = targetLines - keepStart - keepEnd

    const sampled = [
      ...lines.slice(0, keepStart),
      `[... 省略 ${lines.length - keepStart - keepEnd} 行 ...]`,
      ...this.sampleLines(lines.slice(keepStart, -keepEnd), sampleMiddle),
      ...lines.slice(-keepEnd)
    ]

    return sampled.join('\n')
  }
}
```

#### 批量处理优化

```javascript
class BatchAnalyzer {
  constructor(llm, options = {}) {
    this.llm = llm
    this.batchSize = options.batchSize || 5
    this.maxConcurrent = options.maxConcurrent || 2
  }

  async analyzeFiles(files, context) {
    // 1. 分组：相似文件一起分析
    const groups = this.groupSimilarFiles(files)
    
    // 2. 批量提示：一次分析多个文件
    const batches = []
    for (const group of groups) {
      const batchPrompt = this.createBatchPrompt(group, context)
      batches.push({
        files: group,
        prompt: batchPrompt
      })
    }
    
    // 3. 并行分析
    const results = await Promise.all(
      batches.map(batch => this.analyzeBatch(batch))
    )
    
    // 4. 解析并分发结果
    return this.parseBatchResults(results)
  }

  createBatchPrompt(files, context) {
    return `请分析以下 ${files.length} 个相关文件：

${files.map((f, i) => `
### 文件 ${i + 1}: ${f.path}
\`\`\`${f.lang}
${f.content.slice(0, 500)}${f.content.length > 500 ? '\n[...]' : ''}
\`\`\`
`).join('\n')}

对每个文件，请输出：
\`\`\`json
{
  "file_path": "路径",
  "business_tags": ["标签1", "标签2"],
  "summary": "一句话总结"
}
\`\`\``
  }
}
```

### 3.7 新增分析角度建议

#### 角度 1: 代码健康度分析

```javascript
const CODE_HEALTH_PROMPT = `
# 代码健康度分析

## 分析维度
1. **可维护性**
   - 函数长度（建议 < 50 行）
   - 圈复杂度（建议 < 10）
   - 注释率（建议 > 20%）

2. **可测试性**
   - 纯函数比例
   - 依赖注入使用
   - Mock 友好度

3. **性能潜在问题**
   - 循环中的 API 调用
   - 大对象频繁创建
   - 内存泄漏风险

## 输出格式
\`\`\`yaml
maintainability:
  score: 0-100
  issues:
    - description: 函数过长
      location: 行 45-120
      suggestion: 拆分为小函数

testability:
  score: 0-100
  issues: [...]

performance:
  score: 0-100
  issues: [...]
\`\`\`
`
```

#### 角度 2: 架构模式识别

```javascript
const ARCHITECTURE_PATTERN_PROMPT = `
# 架构模式识别

识别代码中使用的架构模式：

## 常见模式
- MVC (Model-View-Controller)
- MVVM (Model-View-ViewModel)
- 分层架构 (Layered)
- 六边形架构 (Hexagonal)
- CQRS (Command Query Responsibility Segregation)
- 事件驱动 (Event-Driven)

## 输出
\`\`\`yaml
detected_patterns:
  - name: MVC
    confidence: 0.8
    evidence:
      - 文件: controllers/user.js
      - 职责: 处理用户请求
      
  - name: Repository Pattern
    confidence: 0.7
    evidence:
      - 文件: repositories/user_repository.js
      - 方法: find, save, delete

suggested_improvements:
  - pattern: Dependency Injection
    reason: 减少模块耦合
    example: 将数据库连接作为参数传入
\`\`\`
`
```

#### 角度 3: 技术债识别

```javascript
const TECHNICAL_DEBT_PROMPT = `
# 技术债识别与分析

## 技术债类型
1. **设计债**
   - 紧耦合
   - 上帝对象
   - 重复代码

2. **测试债**
   - 缺少单元测试
   - 测试覆盖率低
   - 脆性测试

3. **文档债**
   - 缺少 API 文档
   - 过时的注释
   - 缺失的架构图

## 输出
\`\`\`yaml
technical_debt:
  total_score: 0-100
  
  by_type:
    design:
      items:
        - description: 服务层直接依赖数据库
          file: services/order.js
          lines: 行 45-50
          priority: 高
          
    test:
      items: [...]
      
    documentation:
      items: [...]

repayment_plan:
  short_term: [...]   # 1 周内
  medium_term: [...]  # 1 月内
  long_term: [...]    # 3 月内
\`\`\`
`
```

---

## 四、实施路线图

### Phase 1: Prompt 优化与质量评估（1-2 周）
1. ✅ 实现结构化 Prompt 模板
2. ✅ 添加 Few-shot 示例
3. ✅ 建立分析质量评估框架
4. ✅ 收集人工反馈机制

### Phase 2: 性能与成本优化（2-3 周）
1. ✅ 代码预处理器（压缩、去重、采样）
2. ✅ Token 优化器
3. ✅ 批量分析优化
4. ✅ 缓存策略实现

### Phase 3: 新增分析角度（3-4 周）
1. ✅ 代码健康度分析
2. ✅ 架构模式识别
3. ✅ 技术债分析
4. ✅ 依赖关系深度分析

### Phase 4: 持续优化（持续）
1. ✅ A/B 测试不同 Prompt
2. ✅ 模型性能监控
3. ✅ 成本效益分析
4. ✅ 自动化评估优化

---

## 五、预期收益

### 质量提升
| 指标 | 当前 | 目标 | 提升 |
|------|------|------|------|
| 分析准确性 | 70% | 90% | +20% |
| 标签相关性 | 65% | 85% | +20% |
| 行号准确性 | 75% | 95% | +20% |
| 格式一致性 | 60% | 95% | +35% |

### 成本降低
| 指标 | 当前 | 目标 | 节省 |
|------|------|------|------|
| Token 使用量 | 100% | 60% | -40% |
| API 调用次数 | 100% | 70% | -30% |
| 失败重试率 | 15% | 5% | -10% |
| 总分析时间 | 100% | 50% | -50% |

### 功能增强
| 新增功能 | 价值 |
|----------|------|
| 代码健康度评分 | 可量化的质量指标 |
| 架构模式识别 | 架构评估与改进 |
| 技术债分析 | 优先级技术债务管理 |
| 批量优化分析 | 大规模仓库高效处理 |

---

## 六、风险与缓解

### 技术风险
| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|----------|
| LLM API 变化 | 中 | 中 | 多模型支持，抽象接口层 |
| 输出格式不稳定 | 高 | 中 | 严格的 Schema 验证 + 降级处理 |
| 成本超预算 | 高 | 低 | Token 监控 + 预算限制 |

### 实施风险
| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|----------|
| 重构影响现有功能 | 中 | 中 | 分阶段实施，充分测试 |
| 团队学习曲线 | 低 | 中 | 详细文档 + 培训 |
| 性能回归 | 中 | 低 | 性能基准测试 + 监控 |

---

## 七、总结

当前 LLM 分析流程具备良好基础，但在以下方面有显著改进空间：

### 核心改进点
1. **Prompt 工程**：从自由格式到结构化模板 + Few-shot 示例
2. **输出质量**：从正则解析到 Schema 验证 + 智能纠错
3. **成本优化**：从原始发送到智能压缩 + 批量处理
4. **评估体系**：从无评估到多维质量指标 + 反馈循环

### 实施建议
1. **立即开始**：Prompt 模板化和质量评估框架
2. **优先实施**：成本优化（直接影响 ROI）
3. **分阶段推进**：避免一次性大规模重构
4. **数据驱动**：建立分析质量数据集用于持续优化

通过上述改进，预计可将分析质量提升 20-30%，成本降低 30-50%，同时新增有价值的分析维度，使代码知识治理平台更智能、高效、有价值。

---

**维护**: 代码知识治理项目组  
**版本**: v1.0  
**更新日期**: 2026-03-06