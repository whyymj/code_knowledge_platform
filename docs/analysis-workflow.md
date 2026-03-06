# 代码分析平台 - 整体流程文档

> 本文档描述代码知识平台的完整分析流程，包括首轮分析、二轮分析、数据流和输出结构。
> 
> 更新日期：2026-03-06

---

## 一、整体架构

```mermaid
flowchart TB
    subgraph Input["输入层"]
        Repo[代码仓库]
        Config[配置文件]
    end
    
    subgraph FirstPass["首轮分析"]
        Structure[结构分析]
        Overview[生成项目概览]
        FileAnalysis[文件分析]
        SingleFile[单文件分析]
        LargeFile[大文件分段分析]
    end
    
    subgraph SecondPass["二轮分析"]
        Loader[报告加载]
        Dimension[维度分析]
        Flow[流程分析]
        Risk[风险分析]
        Optimization[优化分析]
    end
    
    subgraph Output["输出层"]
        Reports[报告文件]
        JSON[analysis.json]
        Markdown[Markdown报告]
    end
    
    Repo --> Structure
    Structure --> Overview
    Structure --> FileAnalysis
    FileAnalysis --> SingleFile
    FileAnalysis --> LargeFile
    Overview --> Reports
    SingleFile --> Reports
    LargeFile --> Reports
    Reports --> Loader
    Loader --> Dimension
    Dimension --> Flow
    Dimension --> Risk
    Dimension --> Optimization
    Flow --> Reports
    Risk --> Reports
    Optimization --> Reports
    Reports --> JSON
    Reports --> Markdown
```

---

## 二、首轮分析流程

### 2.1 入口

```javascript
// scripts/analyze-one.js
node scripts/analyze-one.js <repo_path> [repo_name]

// scanner/index.js
node scanner/index.js [path] --analyze
```

### 2.2 主流程

```mermaid
flowchart TD
    A[开始分析] --> B[分析代码结构]
    B --> C[获取 package.json]
    C --> D[读取 README]
    D --> E[生成项目概览<br/>LLM调用]
    E --> F[分析核心模块]
    F --> G{文件大小}
    G -->|≤6000 tokens| H[单文件直接分析]
    G -->|>6000 tokens| I[大文件分段分析]
    H --> J[构建业务索引]
    I --> J
    J --> K[分析API]
    K --> L[分析依赖关系]
    L --> M[保存报告]
    M --> N{二轮分析<br/>是否启用?}
    N -->|是| O[执行二轮分析]
    N -->|否| P[分析完成]
    O --> P
```

### 2.3 文件分析详解

#### A. 小文件分析（≤6000 tokens）

```mermaid
flowchart LR
    A[读取文件] --> B[构建System Prompt<br/>+项目概览]
    B --> C[LLM分析<br/>YAML格式]
    C --> D[解析YAML]
    D --> E[转换为Markdown]
    E --> F[返回结果<br/>yamlData + fullAnalysis]
```

**关键参数**：
- `maxFileTokens: 6000`（约 24,000 字符）
- 输出格式：YAML → 解析为结构化数据 → 格式化为 Markdown

#### B. 大文件分析（>6000 tokens）

```mermaid
flowchart TD
    A[大文件内容] --> B[按行拆分]
    B --> C[段1分析<br/>无上下文]
    C --> D[提取上下文]
    D --> E[段2分析<br/>+前文概况]
    E --> F[提取上下文]
    F --> G[段N分析<br/>+前文概况]
    G --> H[LLM合并各段]
    H --> I[返回统一结果]
```

**上下文传递机制**：

| 段号 | 上下文内容 | 注入位置 |
|------|-----------|---------|
| 第1段 | 无 | System Prompt 中无上下文段落 |
| 第2段 | 第1段的功能概述、函数列表、业务标签、结束位置 | System Prompt 新增"前文概况"段落 |
| 第N段 | 第N-1段的上述信息 | 同上 |

**提取的上下文信息**：
```javascript
{
  segmentIndex: 1,
  summary: "用户创建模块，包含30个创建函数",
  functions: [{name: "createUser1", description: "..."}, ...],
  businessTags: ["用户创建", "数据验证"],
  lastFunction: "createUser30"
}
```

---

## 三、二轮分析流程

### 3.1 触发条件

```javascript
// config.js
secondPass: {
  enabled: true,      // 是否启用
  autoRun: true,      // 首轮完成后自动执行
  dimensions: ['flow', 'risk', 'optimization']
}
```

### 3.2 流程

```mermaid
flowchart TD
    A[加载首轮报告] --> B[提取关键信息]
    B --> C{选择维度}
    C -->|flow| D[流程分析<br/>跨文件调用链]
    C -->|risk| E[风险分析<br/>安全与异常]
    C -->|optimization| F[优化分析<br/>性能与质量]
    D --> G[生成专题报告]
    E --> G
    F --> G
    G --> H[更新README索引]
```

### 3.3 维度说明

| 维度 | 输出文件 | 分析内容 | 重点关注 |
|------|----------|----------|----------|
| **flow** | `03-flow-analysis.md` | 2-3个核心业务流程的跨文件调用链 | 业务索引、上下游调用 |
| **risk** | `04-risk-analysis.md` | 安全风险、异常处理遗漏、边界条件 | 输入校验、错误处理 |
| **optimization** | `05-optimization.md` | 可维护性、性能、代码质量优化建议 | 重构机会、性能瓶颈 |

---

## 四、并发控制

### 4.1 文件级并发

```javascript
// PromisePool 控制
maxConcurrentAnalysis: 3  // 同时分析3个文件

// 执行流程
for (const file of files) {
  pool.add(() => analyzeFileWithContext(...))
}
await pool.waitForAll()
```

### 4.2 大文件段级串行

大文件的分段分析改为**串行**（带上下文传递），不再是并发：

```javascript
for (let i = 0; i < segments.length; i++) {
  const result = await analyzeFileSegment(..., previousContext)
  previousContext = extractSegmentContext(result, i + 1)
}
```

**原因**：后一段需要前一段的上下文信息，无法并行。

---

## 五、输出结构

### 5.1 文件清单

```
output/repo-docs/{repo_name}/
├── README.md                    # 报告索引
├── 00-overview.md               # 项目概述
├── 01-files-analysis.md         # 文件分析详情
├── 02-business-index.md         # 业务-代码索引
├── 03-flow-analysis.md          # 流程分析（二轮）
├── 04-risk-analysis.md          # 风险分析（二轮）
├── 05-optimization.md           # 优化建议（二轮）
├── 06-dependencies.md           # 依赖关系图
├── 07-api-doc.md                # API文档（如有）
├── analysis.json                # 完整报告（JSON）
└── meta.json                    # 分析元数据
```

### 5.2 JSON 报告结构

```json
{
  "repoName": "项目名称",
  "package": {
    "name": "包名",
    "version": "版本",
    "description": "描述",
    "dependencies": {},
    "devDependencies": {}
  },
  "overview": "项目概览（Markdown）",
  "stats": {
    "totalFiles": 30,
    "totalLines": 5000,
    "byLanguage": { "javascript": 20, "vue": 10 }
  },
  "modules": [
    {
      "name": "src/components/User.vue",
      "path": "src/components/User.vue",
      "lang": "vue",
      "fullAnalysis": "Markdown格式分析...",
      "yamlData": {
        "business_tags": ["用户管理", "表单验证"],
        "file_purpose": "提供用户管理界面",
        "business_responsibility": "处理用户CRUD操作",
        "functions": [
          {
            "name": "saveUser",
            "params": "userData",
            "description": "保存用户信息",
            "lines": "行 45-52"
          }
        ],
        "business_rules": [
          {
            "rule": "邮箱必须唯一",
            "lines": "行 45-48",
            "function": "validateEmail"
          }
        ],
        "core_flow": [
          {
            "step": 1,
            "meaning": "验证用户输入",
            "lines": "行 45-52"
          }
        ],
        "upstream_downstream": {
          "calls": [{"module": "API模块", "lines": "行 50"}],
          "called_by": [{"module": "路由模块", "location": "router/index.js"}]
        }
      }
    }
  ],
  "businessIndex": {
    "byConcept": [
      {
        "concept": "用户创建",
        "files": [{"path": "src/components/User.vue", "summary": "用户管理"}]
      }
    ],
    "byFile": {
      "src/components/User.vue": {
        "tags": ["用户管理", "表单验证"],
        "rules": [{"rule": "邮箱必须唯一", "lines": "行 45-48"}]
      }
    }
  },
  "apis": ["/api/users", "/api/users/:id"],
  "apiDetails": [
    {
      "method": "POST",
      "path": "/api/users",
      "file": "src/api/users.js"
    }
  ],
  "dependencies": {
    "mermaid": "依赖关系图（Mermaid语法）"
  },
  "analyzedAt": "2026-03-06T01:46:06.451Z",
  "meta": {
    "duration": {
      "overview": 5000,
      "modules": 30000,
      "secondPass": 15000,
      "total": 50000
    },
    "status": {
      "firstPass": "ok",
      "secondPass": { "flow": "ok", "risk": "ok", "optimization": "ok" }
    }
  }
}
```

---

## 六、关键配置

### 6.1 LLM 配置

```javascript
// config.js
llm: {
  provider: 'minimax',
  model: 'MiniMax-M2.5',
  maxConcurrentAnalysis: 3,   // 文件级并发数
  maxFileTokens: 6000         // 大文件拆分阈值（约24K字符）
}
```

### 6.2 分析器配置

```javascript
analyzer: {
  maxFiles: 0,              // 0=不限制文件数
  maxFileSize: 0,           // 0=不限制文件大小
  maxFilesPerBatch: 10,    // 每批处理的文件数（旧模式）
  outputFormat: 'md',        // 'md' | 'both'
  splitReport: 'section'     // false | 'section' | 'section-by-dir'
}
```

### 6.3 批量配置

```javascript
batch: {
  delayBetweenRepos: 2000,   // 仓库间延迟（防卡顿）
  delayBetweenChunks: 500,   // chunk间延迟（旧模式）
  skipRecentHours: 24        // 跳过24小时内已分析的仓库
}
```

### 6.4 二轮分析配置

```javascript
secondPass: {
  enabled: true,
  autoRun: true,
  dimensions: ['flow', 'risk', 'optimization'],
  maxContextChars: 80000,     // 送入LLM的最大字符数
  summaryStrategy: 'overview+index+sample',
  retryOnFail: 1,             // 失败重试次数
  retryDelayMs: 1000,         // 重试延迟
  preferJsonInput: true       // 优先使用JSON作为输入
}
```

---

## 七、数据流图

```mermaid
flowchart TB
    subgraph Code["代码输入"]
        C1[package.json]
        C2[README.md]
        C3[源代码文件]
    end
    
    subgraph Agent["RepoAgent"]
        A1[结构分析]
        A2[LLM客户端]
        A3[报告生成器]
    end
    
    subgraph LLM["Minimax M2.5"]
        L1[项目概览生成]
        L2[文件分析]
        L3[段合并]
        L4[二轮维度分析]
    end
    
    subgraph Storage["输出存储"]
        S1[analysis.json]
        S2[Markdown报告]
        S3[meta.json]
    end
    
    C1 --> A1
    C2 --> A1
    C3 --> A1
    A1 -->|项目信息| A2
    A2 -->|生成请求| L1
    A2 -->|分析请求| L2
    L1 -->|概览文本| A2
    L2 -->|分析结果<br/>YAML格式| A2
    A2 -->|解析YAML| A3
    A3 -->|合并请求| L3
    L3 -->|合并结果| A3
    A3 -->|完整报告| S1
    A3 -->|可读报告| S2
    S1 -->|元数据| S3
    
    S1 -->|加载上下文| A2
    A2 -->|二轮请求| L4
    L4 -->|维度报告| S2
```

---

## 八、使用示例

### 8.1 单仓库分析

```bash
node scripts/analyze-one.js ./my-project my_project --force
```

选项：
- `--force`：强制重新分析（跳过24小时限制）
- `--incremental`：增量分析（只分析变更文件）

### 8.2 批量分析

```bash
node scanner/index.js ./repos --analyze
```

### 8.3 仅二轮分析

```bash
node scripts/batch-second-pass.js --all
```

---

## 九、故障排查

### 9.1 常见问题

| 问题 | 原因 | 解决 |
|------|------|------|
| 分析速度慢 | LLM调用耗时 | 正常现象，单文件分析约10-30秒 |
| 大文件拆分过多 | 文件超大（>50K行） | 建议拆分子模块或排除 |
| YAML解析失败 | LLM输出格式不规范 | 降级为文本处理，不影响整体流程 |
| 二轮分析失败 | 首轮报告不完整 | 检查首轮报告是否存在 |

### 9.2 日志查看

```bash
# 查看分析进度
tail -f output/repo-docs/{repo_name}/meta.json

# 查看完整报告
cat output/repo-docs/{repo_name}/analysis.json | jq '.modules[0].yamlData'
```

---

## 十、版本历史

| 日期 | 版本 | 改动 |
|------|------|------|
| 2026-03-06 | v2.0 | 文件分别分析、YAML格式输出、大文件上下文传递 |
| 2026-03-05 | v1.0 | 基础分析功能、拼接分析模式 |

---

*本文档由 AI 代码分析 Agent 自动生成*
