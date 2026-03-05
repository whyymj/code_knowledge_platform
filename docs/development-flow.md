# 功能模块开发流程规划

> 创建时间: 2026-03-05  
> 规划各功能模块的开发流程、依赖关系与集成方式

---

## 一、模块依赖关系图

```
                    ┌─────────────────────────────────────────────────────────┐
                    │                     CLI 入口层                             │
                    │  scanner/index.js  |  analyze-one.js  |  batch-second-pass  │
                    └─────────────────────────────────────────────────────────┘
                                              │
                    ┌─────────────────────────┼─────────────────────────┐
                    ▼                         ▼
        ┌───────────────────┐     ┌───────────────────┐
        │   RepoAgent       │     │   BatchSecondPass  │
        │   (首轮+二轮)      │     │   (批量二轮)        │
        └─────────┬─────────┘     └─────────┬─────────┘
                  │                          │
        ┌─────────┼─────────┐                │
        ▼         ▼         ▼                ▼
   CodeAnalyzer  RepoAgent  SecondPass   SecondPassLoader
   LLMClient    runSecondPass  Analyzer   SecondPassAnalyzer
        │         │         │                │
        └─────────┴─────────┴────────────────┴─────────────────────────┘
                                              │
                                    ┌─────────┴─────────┐
                                    │   output/repo-docs/  │
                                    │   00~05 + README     │
                                    └───────────────────┘
```

---

## 二、Phase 1 模块开发流程

### 2.1 批量二轮分析

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: 设计
├── 输入: output/repo-docs/ 目录
├── 输出: 各仓库 03/04/05 文件 + 汇总报告
├── 参数: --all | --repo xxx,yyy | --dimensions flow,risk
└── 依赖: SecondPassLoader, SecondPassAnalyzer, RepoAgent.runSecondPass

Step 2: 实现 scripts/batch-second-pass.js
├── 2.1 扫描 repo-docs，筛选「有 00-overview 且无 03-flow」的仓库
├── 2.2 解析 --repo、--dimensions 参数
├── 2.3 循环调用 RepoAgent.runSecondPass(reportDir, repoName)
├── 2.4 收集成功/失败，输出 summary.json 或 console 汇总
└── 2.5 支持 --dry-run 仅列出待处理仓库

Step 3: 集成
├── 复用 RepoAgent.runSecondPass，无需改 RepoAgent
├── 新增 config.secondPass.dimensions 可被 CLI 覆盖
└── 输出: output/batch-second-pass-summary.json

Step 4: 验证
├── node scripts/batch-second-pass.js --dry-run
├── node scripts/batch-second-pass.js --repo comp_area
└── node scripts/batch-second-pass.js --all
```

**文件变更**：
- 新增: `scripts/batch-second-pass.js`
- 修改: `config.js`（可选，支持 dimensions 覆盖）

---

### 2.2 CLI 参数增强

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: analyze-one.js
├── --skip-second-pass: 构造 agent 时 secondPass.enabled = false
├── --dimensions x,y: 覆盖 config.secondPass.dimensions
└── 保持 --second-pass 独立模式不变

Step 2: scanner/index.js
├── --skip-second-pass: 传入 agent 构造
├── --dry-run: 仅执行 findRepos + 输出列表，不调用 agent.analyze
└── --dimensions: 同上

Step 3: 参数解析统一
├── 抽取 scripts/cli-args.js 或使用 minimist
└── 格式: --skip-second-pass | -S, --dimensions flow,risk | -d
```

**文件变更**：
- 修改: `scripts/analyze-one.js`
- 修改: `scanner/index.js`
- 可选: `scripts/cli-args.js`

---

### 2.3 失败重试与降级

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: SecondPassAnalyzer 改造
├── analyzeAll: 单维度 try-catch，失败时 results[dim] = fallbackContent
├── 不再因单维度失败中断
└── 返回 { results, failed: ['risk'] }

Step 2: 指数退避
├── 在 LLMClient 或 SecondPassAnalyzer 中实现
├── delay = baseDelay * (2 ^ attempt)
└── 配置: secondPass.retryDelayMs, secondPass.retryMaxDelayMs

Step 3: 汇总输出
├── runSecondPass 返回 { success, files, failed: [...] }
└── batch-second-pass 汇总各仓库 failed 列表
```

**文件变更**：
- 修改: `analyzer/second_pass_analyzer.js`
- 修改: `analyzer/repo_agent.js` (runSecondPass 返回值)
- 修改: `config.js` (retry 配置)

---

## 三、Phase 2 模块开发流程

### 3.1 README 总览增强

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: 解析器
├── 新增 analyzer/readme_summarizer.js
├── parseFlowReport(path): 提取 ## 流程 N 的标题+业务描述，取前3条
├── parseRiskReport(path): 提取表格前3行
├── parseOptimizationReport(path): 提取高优先级建议前3条
└── 输出: { flows: [], risks: [], optimizations: [] }

Step 2: 生成摘要区块
├── 模板: ## 快速概览 \n ### 核心流程 \n ... \n ### 主要风险 \n ... \n ### 优先优化 \n ...
├── 插入位置: README 中「本报告已拆分为多个文件」之前
└── 调用时机: runSecondPass 完成后 或 独立脚本

Step 3: 集成
├── 方案A: runSecondPass 末尾调用 _updateReadmeWithSummary
├── 方案B: 独立 scripts/enrich-readme.js，可单独执行
└── 建议: 方案A，二轮完成后自动生成
```

**文件变更**：
- 新增: `analyzer/readme_summarizer.js`
- 修改: `analyzer/repo_agent.js` (_updateReadmeWithSummary)

---

### 3.2 分析元数据

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: RepoAgent.analyze 计时
├── 各阶段 Date.now() 记录: overviewStart, modulesStart, ...
├── 汇总 duration: { overview: ms, modules: ms, secondPass: ms }
└── 写入 report.meta.duration

Step 2: LLM Token 统计
├── 检查 Minimax API 响应是否含 usage / base_resp.usage
├── LLMClient.request 解析并返回 { content, usage }
├── RepoAgent 累加 tokenUsage: { input, output, total }
└── 写入 report.meta.tokenUsage

Step 3: 分析状态
├── report.meta.status = { firstPass: 'ok', secondPass: { flow: 'ok', risk: 'fail' } }
└── 便于后续增量/重跑判断
```

**文件变更**：
- 修改: `llm/client.js` (返回 usage)
- 修改: `analyzer/repo_agent.js` (计时、累加、写入 meta)

---

## 四、Phase 3 模块开发流程

### 4.1 依赖关系图

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: 依赖解析器
├── 新增 analyzer/dependency_analyzer.js
├── 使用 @babel/parser 解析 .js/.vue/.ts
├── 提取 import/require 目标，解析为相对路径 → 绝对路径
└── 输出: Map<filePath, string[]>

Step 2: 图构建
├── 构建邻接表或边列表
├── 支持层级: 文件级 / 目录级（合并同目录）
└── 过滤 node_modules、排除配置

Step 3: Mermaid 输出
├── 格式: graph TD \n A --> B \n B --> C
├── 节点过多时按目录折叠或分图
└── 写入 06-dependencies.md

Step 4: 集成
├── 在 RepoAgent.analyze 中，saveReport 前调用
├── 或作为独立「三轮」分析，依赖首轮文件列表
└── 需读取源码，故依赖 repoPath
```

**文件变更**：
- 新增: `analyzer/dependency_analyzer.js`
- 修改: `analyzer/repo_agent.js` 或 新增 `analyzer/third_pass_deps.js`

---

### 4.2 API 文档生成

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: 路由解析增强
├── 扩展 code_analyzer.js detectAPIs
├── Vue Router: routes 数组、path/component
├── Express/Koa: app.get/post、router.METHOD
└── 输出: [{ method, path, handler, file }]

Step 2: 参数/响应推断
├── 读取 handler 对应文件，解析 JSDoc @param @returns
├── 或解析 TypeScript 类型
└── 输出: { params: [], response: {} }

Step 3: OpenAPI 输出
├── 构建 OpenAPI 3.0 JSON 结构
├── paths, components.schemas
└── 写入 07-api-doc.md 或 api-spec.json
```

---

### 4.3 增量分析

```
开发流程
────────────────────────────────────────────────────────────────────────────

Step 1: 变更检测
├── git diff --name-only HEAD~1 或 指定 commit
├── 或 mtime 对比 analysis.json.analyzedAt 与文件 mtime
└── 输出: changedFiles[]

Step 2: 增量首轮
├── 仅对 changedFiles 执行 analyzeFileChunk
├── 合并到已有 report.modules（按 path 覆盖）
├── 更新 report.analyzedAt
└── 全量保存

Step 3: 增量二轮
├── 首轮更新后，二轮基于新 report 重跑
└── 与现有 runSecondPass 一致，无需改
```

---

## 五、执行顺序与依赖

```
必须先后顺序:
  批量二轮 ──依赖──> runSecondPass (已有)
  CLI 增强 ──无依赖──> 可并行
  失败重试 ──修改──> SecondPassAnalyzer

  README 总览 ──依赖──> 03/04/05 已生成
  分析元数据 ──修改──> RepoAgent, LLMClient

  依赖关系图 ──依赖──> 源码读取 (repoPath)
  API 文档 ──依赖──> code_analyzer 扩展
  增量分析 ──依赖──> git / 变更检测
```

---

**维护**：代码知识治理项目组  
**更新**：2026-03-05
