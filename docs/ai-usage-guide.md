# 分析功能 - AI 调用指南

> 供 AI Agent 或自动化脚本调用分析功能时参考

---

## 一、入口与命令

### 1.1 主入口

| 命令 | 用途 |
|------|------|
| `node scanner/index.js [path]` | 仅扫描仓库，提取元数据 |
| `node scanner/index.js [path] --analyze` | 扫描 + 首轮 + 二轮分析 |
| `node scripts/analyze-one.js <repo_path> [repo_name]` | 单仓库分析 |
| `node scripts/batch-second-pass.js --all` | 批量二轮（对已有首轮报告的仓库） |

### 1.2 常用参数

| 参数 | 简写 | 适用命令 | 说明 |
|------|------|----------|------|
| `--analyze` | `-a` | scanner | 开启 AI 分析 |
| `--skip-second-pass` | `-S` | scanner, analyze-one | 首轮后不执行二轮 |
| `--second-pass` | `-s` | analyze-one | 仅执行二轮（需已有首轮报告） |
| `--force` | `-f` | scanner, analyze-one, batch-second-pass | 强制重跑，忽略近期跳过 |
| `--incremental` | `-i` | scanner, analyze-one | 增量分析，仅分析变更文件 |
| `--dry-run` | `-n` | scanner, batch-second-pass | 仅列出待处理，不执行 |
| `--dimensions` | `-d` | analyze-one, batch-second-pass | 二轮维度，如 `flow,risk` |
| `--repo=` | `-r` | batch-second-pass | 指定仓库，如 `--repo=comp_area,xxx` |

### 1.3 npm scripts

```bash
npm run scan                    # 仅扫描当前目录
npm run scan:analyze           # 扫描 + 分析当前目录
npm run analyze:one            # 需传参: node scripts/analyze-one.js <path> [name]
npm run batch:second-pass      # 批量二轮
npm run batch:second-pass:dry  # 批量二轮 dry-run
```

---

## 二、输入输出

### 2.1 输入

| 场景 | 输入 |
|------|------|
| 扫描/分析 | 仓库根目录路径（含 .git） |
| 单仓库分析 | `repo_path`（仓库路径）, `repo_name`（可选，默认取路径最后一段） |
| 批量二轮 | 无需路径，从 `output/repo-docs/` 读取 |

### 2.2 输出目录结构

```
output/
├── repos.json                 # 仓库元数据
├── reports/                   # 清单报告
│   ├── inventory.md
│   ├── domain.md
│   └── tech-stack.md
└── repo-docs/                 # 单仓库分析报告
    └── {repoName}/
        ├── .last-analyzed     # 最近分析时间戳（用于跳过判断）
        ├── README.md
        ├── 00-overview.md
        ├── 01-files-analysis.md
        ├── 02-business-index.md
        ├── 03-flow-analysis.md
        ├── 04-risk-analysis.md
        ├── 05-optimization.md
        ├── 06-dependencies.md # 依赖关系图（Mermaid）
        ├── 07-api-doc.md     # API 文档（若有路由）
        ├── meta.json         # 分析元数据（duration、status）
        └── analysis.json    # 完整结构（若 secondPass.enabled）
```

### 2.3 已分析判断

- **标识文件**：`output/repo-docs/{repoName}/.last-analyzed`
- **内容**：ISO 时间戳
- **跳过**：若 `config.batch.skipRecentHours > 0` 且时间在窗口内，则跳过（可用 `--force` 覆盖）

---

## 三、配置 (config.js)

### 3.1 关键配置项

```javascript
// 输出路径
output: {
  repoDocs: './output/repo-docs'   // 分析报告目录
}

// 批量行为
batch: {
  skipRecentHours: 24,    // 近期跳过，0=不跳过
  delayBetweenRepos: 2000,
  delayBetweenChunks: 500
}

// 二轮分析
secondPass: {
  enabled: true,
  autoRun: true,
  dimensions: ['flow', 'risk', 'optimization']
}
```

### 3.2 环境要求

- Node.js
- 已安装依赖：`npm install`
- LLM API：需有效 Minimax API Key（见 `llm/client.js`）

---

## 四、调用示例

### 4.1 分析单个仓库（首轮 + 二轮）

```bash
node scripts/analyze-one.js /path/to/comp_area comp_area
```

### 4.2 仅对已有首轮报告执行二轮

```bash
node scripts/analyze-one.js . comp_area --second-pass
```

### 4.3 批量扫描并分析

```bash
node scanner/index.js /path/to/workspace --analyze
```

### 4.4 批量二轮（对已有首轮、无二轮的仓库）

```bash
node scripts/batch-second-pass.js --all
```

### 4.5 强制重跑（忽略近期跳过）

```bash
node scripts/analyze-one.js . comp_area --force
```

---

## 五、错误与退出

| 情况 | 行为 |
|------|------|
| 分析失败 | 打印错误，`process.exit(1)` |
| 跳过（近期已分析） | 打印 `⏭️ 跳过`，不退出 |
| 二轮无产出 | 打印提示，`process.exit(1)` |

---

## 六、文档索引

| 文件 | 说明 |
|------|------|
| `README.md` | 项目概述与架构 |
| `docs/ai-usage-guide.md` | 本文件，AI 调用指南 |
| `docs/batch-optimization.md` | 批量防卡顿 |
| `docs/second-pass-analysis-design.md` | 二轮分析设计 |
| `docs/improvement-plan.md` | 改进计划 |
| `docs/development-flow.md` | 开发流程 |
