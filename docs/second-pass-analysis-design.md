# 二轮分析功能 - 设计文档

> 基于首轮分析文档进行深度分析，补充跨文件流程、风险点、优化建议等  
> **版本**: v1.1 | **更新**: 2026-03-05 | 优化与扩展设计

---

## 1. 背景与目标

### 1.1 现状

- **首轮分析**：逐文件分析，产出 00-overview、01-files-analysis、02-business-index
- **局限**：单文件视角，缺少跨文件流程、风险、优化等维度

### 1.2 目标

- 以首轮文档为背景知识，进行二轮深度分析
- 产出：跨文件流程、风险与遗漏、优化建议等专题报告
- 支持配置化选择分析维度

---

## 2. 功能范围

### 2.1 二轮分析维度

| 维度 | 说明 | 产出文件 | 优先级 |
|------|------|----------|--------|
| flow | 跨文件业务流程、调用链 | 03-flow-analysis.md | P0 |
| risk | 风险点、遗漏、异常处理 | 04-risk-analysis.md | P1 |
| optimization | 可维护性、性能、重构建议 | 05-optimization.md | P2 |

### 2.2 输入输出

| 项目 | 说明 |
|------|------|
| **输入** | 首轮生成的 00-overview、01-files-analysis、02-business-index（或 analysis.json） |
| **输出** | 按维度拆分的 Markdown 报告，追加到现有报告目录 |
| **更新** | README.md 增加二轮报告链接 |

---

## 3. 架构设计

### 3.1 整体流程

```
┌─────────────────────────────────────────────────────────────┐
│                     二轮分析流程                              │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  首轮报告目录                   二轮分析引擎                  │
│  ┌──────────────┐              ┌──────────────────────┐    │
│  │ 00-overview   │──────────────▶│ 1. 加载 & 摘要        │    │
│  │ 01-files      │              │ 2. 按维度调用 LLM     │    │
│  │ 02-business   │              │ 3. 生成专题报告        │    │
│  └──────────────┘              └──────────────────────┘    │
│                                        │                    │
│                                        ▼                    │
│                               ┌──────────────────────┐     │
│                               │ 03-flow-analysis     │     │
│                               │ 04-risk-analysis     │     │
│                               │ 05-optimization      │     │
│                               │ README 更新          │     │
│                               └──────────────────────┘     │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 模块划分

| 模块 | 职责 |
|------|------|
| SecondPassLoader | 加载首轮报告，按 token 限制做摘要/截断 |
| SecondPassAnalyzer | 按维度调用 LLM，生成专题报告 |
| SecondPassOrchestrator | 编排二轮流程，更新 README |

---

## 4. 详细设计

### 4.1 配置设计

```javascript
// config.js
analyzer: {
  // ... 现有配置
  secondPass: {
    enabled: true,
    autoRun: true,           // 首轮完成后自动执行
    dimensions: ['flow', 'risk', 'optimization'],
    maxContextChars: 80000,   // 约 20K tokens，预留输出 4K
    summaryStrategy: 'overview+index+sample',
    dimensionOrder: null,     // null=并行 | ['flow','risk','optimization']=串行
    retryOnFail: 1,          // 单维度失败重试次数
    preferJsonInput: true     // 优先使用 analysis.json 构建上下文
  }
}
```

**Token 估算**：Minimax M2.5 输入输出总限制 204800，二轮单次调用建议输入 ≤80K 字符（约 20K tokens），预留 4K 输出。

### 4.2 上下文摘要策略

首轮文档可能超 token 限制，需摘要策略：

| 策略 | 说明 | 适用场景 |
|------|------|----------|
| overview+index | 仅传 overview + business-index | 小项目 |
| overview+index+sample | 上述 + 每个文件前 500 字 | 默认 |
| overview+index+keyFiles | 上述 + 按业务标签选关键文件全文 | 大项目 |
| full | 尽量传全文，超限则截断 | 小项目 |

### 4.3 各维度 Prompt 设计

#### 4.3.1 跨文件流程 (flow)

```
系统角色：资深架构师，擅长梳理代码调用链和业务流程。

任务：基于以下项目分析文档，梳理 2-3 个核心业务流程的跨文件调用链。优先从「业务索引」和「上下游调用」中提取调用关系。

输出格式（严格遵循）：
## 流程 1: [流程名称]
- **业务描述**：一句话说明该流程的业务目的
- **调用链**：`文件A` (行X) → `文件B` (行Y) → `文件C` (行Z)
- **关键节点**：每个节点的职责说明

## 流程 2: ...

## 流程 3: ...（如有）

约束：仅使用文档中出现的文件路径和行号，不要编造。若信息不足，标注「根据现有文档暂无法判断」。
```

#### 4.3.2 风险分析 (risk)

```
系统角色：安全与质量专家，擅长识别代码中的潜在风险与遗漏。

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

约束：每个分类至少 1 条；若无发现可写「未发现明显问题」；仅引用文档中的路径和行号。
```

#### 4.3.3 优化建议 (optimization)

```
系统角色：代码重构与性能优化专家。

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

约束：优先级为 高/中/低；每个分类至少 1 条；仅引用文档中的路径。
```

### 4.4 文件结构

```
output/repo-docs/{repoName}/
├── README.md              # 增加二轮报告链接
├── 00-overview.md
├── 01-files-analysis.md
├── 02-business-index.md
├── 03-flow-analysis.md    # 新增
├── 04-risk-analysis.md    # 新增
└── 05-optimization.md     # 新增
```

---

## 5. 实现计划

### 5.1 阶段划分

| 阶段 | 内容 | 工时 |
|------|------|------|
| Phase 1 | SecondPassLoader：加载首轮报告、摘要策略 | 0.5 天 |
| Phase 2 | SecondPassAnalyzer：flow 维度实现 | 0.5 天 |
| Phase 3 | risk、optimization 维度实现 | 0.5 天 |
| Phase 4 | 集成到 analyze 流程、README 更新 | 0.5 天 |
| Phase 5 | 配置、测试、文档 | 0.5 天 |

### 5.2 文件变更清单

| 文件 | 变更类型 |
|------|----------|
| analyzer/second_pass_loader.js | 新增 |
| analyzer/second_pass_analyzer.js | 新增 |
| analyzer/repo_agent.js | 修改：集成二轮调用 |
| config.js | 修改：增加 secondPass 配置 |
| scripts/analyze-one.js | 修改：支持 --second-pass 或自动触发 |

### 5.3 接口设计

```javascript
// SecondPassLoader
class SecondPassLoader {
  loadContext(reportDir, options) => string
  // options: { strategy, maxChars, preferJson }
  // 返回拼接后的上下文字符串，长度不超过 maxChars
}

// SecondPassAnalyzer
class SecondPassAnalyzer {
  constructor(options)  // { llm, dimensions, retryOnFail }
  async analyzeDimension(dimension, context, repoName) => string
  async analyzeAll(context, repoName) => { flow?: string, risk?: string, optimization?: string }
}

// RepoAgent 新增方法
async runSecondPass(reportDir, repoName) => { success: boolean, files: string[] }
// reportDir 默认: path.join(outputDir, repoName)
```

---

## 6. 使用方式

### 6.1 自动模式

首轮分析完成后，若 `secondPass.enabled: true`，自动执行二轮。

### 6.2 独立模式

```bash
# 对已有首轮报告执行二轮分析
node scripts/analyze-one.js /path/to/repo repoName --second-pass
```

### 6.3 配置示例

```javascript
// 仅执行 flow 维度
secondPass: { enabled: true, dimensions: ['flow'] }

// 关闭二轮
secondPass: { enabled: false }
```

---

## 7. 风险与缓解

| 风险 | 缓解 |
|------|------|
| 上下文超限 | 摘要策略、按维度分批 |
| LLM 输出不稳定 | 明确输出格式、示例 |
| 二轮耗时增加 | 可配置关闭、异步执行 |
| 首轮文档质量影响二轮 | 二轮 Prompt 中说明「若信息不足可标注」 |

---

## 8. 附录

### 8.1 术语

- **首轮**：基于代码的逐文件分析
- **二轮**：基于首轮文档的专题深度分析
- **维度**：flow / risk / optimization

### 8.2 参考

- 首轮分析实现：analyzer/repo_agent.js
- 报告结构：output/repo-docs/{repoName}/

---

## 9. 优化与扩展设计（v1.1 新增）

### 9.1 上下文来源优先级

二轮分析可同时使用 Markdown 与 JSON 两种输入，优先使用结构化数据以提升摘要效率：

| 优先级 | 来源 | 说明 |
|--------|------|------|
| 1 | analysis.json | 结构化，含 modules、businessIndex，便于按需抽取 |
| 2 | 00-overview.md | 项目概述，必传 |
| 3 | 02-business-index.md | 业务索引，对 flow 维度关键 |
| 4 | 01-files-analysis.md | 文件分析，体量大，需摘要 |

**实现建议**：若存在 `analysis.json`，优先从中构建上下文；否则回退到 Markdown 文件读取。

### 9.2 摘要策略实现细则

```
策略: overview+index+sample
────────────────────────────────────────────────────────────
1. 加载 00-overview.md 全文
2. 加载 02-business-index.md 全文
3. 从 01-files-analysis 或 modules 中：
   - 按业务标签排序，优先选择 byConcept 中出现频次高的文件
   - 每个文件取：业务标签 + 文件功能 + 核心流程 + 上下游调用（约 500 字）
   - 若仍超限，按目录分组，每组取 1-2 个代表文件
4. 拼接为单一 context 字符串，截断至 maxContextChars
```

```
策略: overview+index+keyFiles
────────────────────────────────────────────────────────────
1. 同 overview+index+sample 的 1-2 步
2. 从 businessIndex.byConcept 提取 top 5-10 业务概念
3. 获取这些概念对应的文件路径列表
4. 从 01-files-analysis 或 modules 中取这些文件的完整分析
5. 其余文件仅保留文件名 + 业务标签一行
```

### 9.3 维度间依赖与并行

| 维度 | 依赖 | 可并行 |
|------|------|--------|
| flow | 无 | ✅ 可与 risk、optimization 并行 |
| risk | 无 | ✅ |
| optimization | 建议在 flow 之后（可引用流程结论） | 可选 |

**建议**：默认三个维度并行执行，减少总耗时；若需 optimization 引用 flow 结论，可配置 `dimensionOrder: ['flow', 'risk', 'optimization']` 串行。

### 9.4 输出格式约束

为提升 LLM 输出稳定性，各维度 Prompt 末尾增加：

```
输出要求：
- 使用 Markdown 格式
- 若信息不足无法分析某类内容，请写明「根据现有文档暂无法判断」
- 不要编造文件路径或行号，仅使用文档中出现的
- 每个维度至少输出 1 条有效结论，否则说明原因
```

### 9.5 大仓库分片策略

当首轮文档总字符数 > maxContextChars 时：

1. **flow**：可拆分为「按业务概念分片」，每个概念单独调用 LLM，最后合并
2. **risk**：按目录分片，每个目录一批
3. **optimization**：同 risk，或仅基于 overview + business-index 做全局建议

---

## 10. 实现细节补充

### 10.1 SecondPassLoader 伪代码

```javascript
class SecondPassLoader {
  loadContext(reportDir, strategy, maxChars) {
    const hasJson = exists(join(reportDir, 'analysis.json'))
    let overview, index, filesContent

    if (hasJson) {
      const data = require(join(reportDir, 'analysis.json'))
      overview = data.overview
      index = this.formatBusinessIndex(data.businessIndex)
      filesContent = this.summarizeModules(data.modules, strategy, maxChars)
    } else {
      overview = readFile(join(reportDir, '00-overview.md'))
      index = readFile(join(reportDir, '02-business-index.md'))
      filesContent = this.summarizeFromFilesMd(reportDir, strategy, maxChars)
    }

    const combined = [overview, index, filesContent].join('\n\n---\n\n')
    return combined.length > maxChars ? combined.slice(0, maxChars) + '\n\n[上下文已截断]' : combined
  }

  summarizeModules(modules, strategy, maxChars) {
    const perFile = strategy === 'overview+index+sample' ? 500 : 2000
    return modules.slice(0, Math.ceil(maxChars / perFile))
      .map(m => `${m.path}\n${(m.fullAnalysis || '').slice(0, perFile)}`)
      .join('\n\n---\n\n')
  }
}
```

### 10.2 SecondPassAnalyzer 维度注册

```javascript
const DIMENSION_PROMPTS = {
  flow: {
    system: '你是一位资深架构师...',
    outputFile: '03-flow-analysis.md'
  },
  risk: { ... },
  optimization: { ... }
}

async analyzeDimension(dimension, context, repoName) {
  const config = DIMENSION_PROMPTS[dimension]
  const result = await this.llm.chatWithSystem(config.system, context, { max_tokens: 4000 })
  return this.normalizeOutput(result, dimension)
}
```

### 10.3 README 更新模板

```markdown
| [03-flow-analysis.md](./03-flow-analysis.md) | 跨文件流程与调用链 |
| [04-risk-analysis.md](./04-risk-analysis.md) | 风险点与异常处理 |
| [05-optimization.md](./05-optimization.md) | 优化与重构建议 |
```

---

## 11. 错误处理与降级

| 场景 | 处理方式 |
|------|----------|
| 首轮报告目录不存在 | 跳过二轮，输出警告 |
| 缺少 00-overview | 使用 02-business-index 或 analysis.json.overview 替代 |
| 单维度 LLM 调用失败 | 重试 1 次；仍失败则写入 `04-risk-analysis.md` 为「分析失败: {error}」 |
| 全部维度失败 | 不更新 README，保留首轮报告 |
| 上下文超限 | 按策略截断，并在 Prompt 中说明「以下为摘要，部分内容可能不完整」 |

---

## 12. 可扩展性设计

### 12.1 新增维度

在 `DIMENSION_PROMPTS` 中增加配置即可，无需改流程：

```javascript
DIMENSION_PROMPTS.dependencies = {
  system: '...',
  outputFile: '06-dependencies.md'
}
```

### 12.2 自定义摘要策略

```javascript
summaryStrategy: 'custom',
customSummarizer: (reportDir, maxChars) => {
  // 用户自定义逻辑
  return string
}
```

### 12.3 与首轮联动

- 首轮 `saveReport` 完成后，若 `secondPass.enabled` 且 `autoRun: true`，自动调用 `runSecondPass`
- 二轮可读取 `analysis.json` 中的 `analyzedAt`，在报告头部标注「基于首轮报告 {analyzedAt} 生成」
