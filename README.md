# 代码知识治理平台 - 功能说明与架构设计

> **版本**: v2.0  
> **日期**: 2026-03-06  
> **状态**: 基础功能已完成，支持多种 LLM Provider

---

## 1. 项目概述

### 1.1 目标

建设企业级代码知识治理平台，实现：
- 100+ 仓库的自动化扫描与元数据提取
- 基于 AI 的代码逻辑分析与文档生成
- 可检索的知识库系统

### 1.2 当前状态

| 功能 | 状态 | 说明 |
|------|------|------|
| 仓库扫描 | ✅ 完成 | 146 个仓库 |
| 元数据提取 | ✅ 完成 | package.json、README |
| 分类处理 | ✅ 完成 | 业务域、技术栈 |
| AI 分析 | ⚠️ 部分 | 需要有效 API Key |
| 本地存储 | ✅ 完成 | SQLite + JSON + Markdown |

---

## 2. 功能说明

### 2.1 仓库扫描

**功能**: 自动发现并扫描 GitLab Team 仓库

**流程**:
1. 遍历指定目录
2. 检测 `.git` 目录
3. 获取 `git remote` URL
4. 过滤 `gitlab-team.smzdm.com` / `gitlab-team.zdm.net`
5. 提取元数据并存储

**输出**:
- 仓库名称、路径、远程地址
- 技术栈 (语言、框架)
- 业务域分类

### 2.2 元数据提取

**支持格式**:
- JavaScript/TypeScript: `package.json`
- Java: `pom.xml`, `build.gradle`
- Go: `go.mod`
- Python: `requirements.txt`

**提取内容**:
```json
{
  "name": "包名",
  "version": "版本",
  "description": "描述",
  "dependencies": ["依赖列表"],
  "devDependencies": ["开发依赖"],
  "scripts": ["脚本命令"]
}
```

### 2.3 分类处理

**业务域分类**:
| 分类 | 前缀/规则 |
|------|-----------|
| BGM后台 | `bgm_` |
| H5移动端 | `h5_` |
| PC移动端 | `pc_`, `mobile_` |
| 组件库 | `comp_` |
| 小程序 | `wx_` |
| 编辑器 | 包含 `editor` |
| Hybrid | `app_`, `hybrid` |
| 低代码/AIGC | `lowcode`, `aigc` |
| 工具/基建 | `zdm`, `fe_platform` |

**技术栈分类**:
| 框架 | 检测方式 |
|------|----------|
| Vue3 | `vue` + `vite` |
| Vue2 | `vue` (无 vite) |
| Nuxt | `nuxt` |
| React | `react` |
| Angular | `@angular/core` |

### 2.4 AI 分析 (可选)

**功能**: 使用 LLM 分析代码逻辑，生成模块功能说明

**流程**:
1. 扫描代码文件结构
2. 按目录分组
3. 读取关键文件内容
4. 调用 Minimax API 分析
5. 生成 Markdown 报告

**输出**:
```markdown
# {repo_name} - 代码分析报告

## 项目概述
(AI 生成)

## 代码统计
- 总文件数
- 语言分布

## 模块分析
### src
(每个模块的功能说明)

## API 路由
- /api/xxx
```

### 2.5 数据存储

**SQLite**:
- 持久化存储
- 支持查询、统计

**JSON**:
- 导出备份
- 便于程序处理

**Markdown**:
- 可读报告
- 清单、技术栈分布、业务域分布

---

## 3. 架构设计

### 3.1 系统架构

```
┌─────────────────────────────────────────────────────────────────┐
│                         应用层                                    │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  CLI: node scanner/index.js [path] [--analyze]           │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                       Scanner 层                                 │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌───────────┐   │
│  │  Finder   │→ │ Classifier│→ │ Extractor │→ │  Storage  │   │
│  │ 仓库发现   │  │ 分类器    │  │ 元数据提取 │  │ 存储      │   │
│  └───────────┘  └───────────┘  └───────────┘  └───────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                     Analyzer 层 (AI)                             │
│  ┌───────────┐  ┌───────────┐  ┌───────────────────────────┐   │
│  │ CodeAnalyzer│→│ RepoAgent │→│ LLM (Minimax API)        │   │
│  │ 代码结构   │  │ 分析代理   │  │ 代码逻辑分析             │   │
│  └───────────┘  └───────────┘  └───────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│                       Storage 层                                 │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐                  │
│  │  SQLite   │  │   JSON    │  │ Markdown  │                  │
│  │ repos.db  │  │ repos.json│  │ reports/  │                  │
│  └───────────┘  └───────────┘  └───────────┘                  │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 模块设计

```
code-knowledge-platform/
├── config.js                 # 配置文件
├── scanner/
│   ├── index.js             # 主入口
│   ├── finder.js            # 仓库发现
│   └── classifier.js        # 分类器
├── extractors/
│   └── js_extractor.js     # JS 元数据提取
├── analyzer/
│   ├── code_analyzer.js    # 代码结构分析
│   └── repo_agent.js       # 仓库分析 Agent
├── llm/
│   └── client.js           # LLM 调用
├── storage/
│   ├── sqlite.js           # SQLite 存储
│   └── report.js           # 报告生成
└── output/
    ├── repos.db            # 数据库
    ├── repos.json          # JSON
    ├── reports/           # 清单报告
    └── repo-docs/         # AI 分析报告
```

### 3.3 数据流

```
输入: 目录路径
    ↓
Finder.findRepos() → 获取仓库列表
    ↓
JsExtractor.extract() → 提取元数据
    ↓
Classifier.classify() → 分类处理
    ↓
SqliteStorage.saveRepo() → 存入数据库
    ↓
[可选] RepoAgent.analyze() → AI 分析
    ↓
ReportGenerator.generate() → 生成报告
    ↓
输出: repos.db, repos.json, reports/
```

---

## 4. 使用方式

> **AI 调用**：详见 [docs/ai-usage-guide.md](./docs/ai-usage-guide.md)，含命令、参数、输出结构及调用示例。

### 4.1 安装

```bash
cd code-knowledge-platform
npm install sqlite3
```

### 4.2 运行

```bash
# 仅扫描 (快速)
node scanner/index.js /path/to/workspace

# 扫描 + AI 分析
node scanner/index.js /path/to/workspace --analyze

# 扫描 + 分析，但跳过二轮
node scanner/index.js /path/to/workspace --analyze --skip-second-pass

# 仅列出待处理仓库 (dry-run)
node scanner/index.js /path/to/workspace --dry-run

# 单仓库分析
node scripts/analyze-one.js /path/to/repo repoName

# 仅二轮分析（对已有首轮报告）
node scripts/analyze-one.js . comp_area --second-pass

# 批量二轮分析
node scripts/batch-second-pass.js --all
node scripts/batch-second-pass.js --repo=comp_area,xxx
node scripts/batch-second-pass.js --dry-run

# 强制重跑（忽略近期已分析）
node scripts/analyze-one.js . comp_area --force
node scanner/index.js . --analyze --force

# 增量分析（仅分析 .last-analyzed 之后变更的文件）
node scripts/analyze-one.js /path/to/repo repoName --incremental
node scanner/index.js /path/to/workspace --analyze --incremental
```

### 4.3 测试

```bash
npm test   # 运行 tests/ 下所有测试（Node 18+）
```

### 4.4 输出

```bash
# 查看 SQLite 数据
sqlite3 output/repos.db "SELECT name, domain, framework FROM repos LIMIT 10;"

# 查看 JSON
cat output/repos.json | jq '.[0]'

# 查看报告
cat output/reports/inventory.md
```

---

## 5. 后续功能规划

### 5.1 已完成: Phase 3

| 功能 | 说明 |
|------|------|
| 依赖关系图 | `06-dependencies.md`，解析 import/require，输出 Mermaid 图 |
| API 文档 | `07-api-doc.md`，支持 Express/Koa/Vue Router 路由 |
| 增量分析 | `--incremental`，仅分析 mtime 晚于 `.last-analyzed` 的变更文件 |

### 5.2 第二阶段: 深度分析与知识提取

| 功能 | 说明 |
|------|------|
| 入口点识别 | 扫描 main/index 文件 |
| API 映射 | AST 解析路由定义 |
| 领域模型提取 | 实体类分析 |

### 5.3 第三阶段: 文档体系

| 功能 | 说明 |
|------|------|
| 文档同步 | README 自动更新 |

### 5.4 第四阶段: AI 能力

| 功能 | 说明 |
|------|------|
| 需求分析 | AI 理解需求、影响分析 |
| 代码生成 | 框架代码生成 |
| 智能问答 | 基于知识库的问答 |

### 5.5 第五阶段: 运营

| 功能 | 说明 |
|------|------|
| 增量扫描 | 监听代码变更 |
| 知识库维护 | 定期更新 |
| Web UI | 可视化界面 |

---

## 6. 配置说明

### 6.1 环境变量配置

项目支持多种 LLM Provider，通过环境变量配置：

```bash
# 复制配置模板
cp .env.example .env

# 编辑 .env 文件，配置你的 LLM Provider
```

**支持的 Provider**:
- **OpenAI**: GPT-4, GPT-3.5 等 (默认)
- **Anthropic**: Claude 3.5 Sonnet 等
- **Minimax**: MiniMax-M2.5 等
- **Custom**: OpenAI 兼容接口 (Ollama, LocalAI, vLLM 等)

**快速配置示例**:

```bash
# OpenAI (推荐)
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-xxxxx

# 或 Anthropic Claude
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-xxxxx

# 或本地 Ollama
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:11434/v1
CUSTOM_MODEL=llama2
```

详细配置请参考: [docs/llm-providers.md](./docs/llm-providers.md)

### 6.2 config.js

```javascript
module.exports = {
  // 扫描根目录
  root: process.argv[2] || process.cwd(),
  
  // GitLab 域名过滤
  teamDomains: [
    'gitlab-team.smzdm.com',
    'gitlab-team.zdm.net'
  ],
  
  // 排除目录
  excludeDirs: ['node_modules', '.git', 'dist', ...],
  
  // 数据库
  db: { path: './output/repos.db' },
  
  // LLM 配置 (支持多个 Provider)
  llm: {
    provider: 'openai', // 可通过环境变量 LLM_PROVIDER 配置
    model: undefined,  // 不设置则使用 provider 默认模型
    // 详细配置请参考 docs/llm-providers.md
  }
}
```

### 6.3 测试 LLM 连接

```bash
# 测试 OpenAI 连接
npm run test:llm openai

# 测试 Anthropic 连接
npm run test:llm anthropic

# 测试本地 Ollama
npm run test:llm custom
```

---

## 7. 附录

### 7.1 当前扫描结果

| 指标 | 数值 |
|------|------|
| 仓库总数 | 146 |
| BGM 后台 | 21 |
| 组件库 | 53 |
| H5 移动端 | 22 |
| PC 移动端 | 22 |
| 编辑器 | 10 |
| 低代码/AIGC | 3 |

### 7.2 技术栈分布

| 框架 | 数量 |
|------|------|
| Vue2 | ~48 |
| Vue3 | ~17 |
| Nuxt | ~22 |
| React | 2 |

---

**维护**: 代码知识治理项目组  
**更新**: 2026-03-05
