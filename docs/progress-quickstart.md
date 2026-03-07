# 进度显示优化 - 快速开始

## 改进内容

### 1. 实时进度显示
- 📊 文件分析进度条（百分比 + 预计剩余时间）
- 🔄 LLM 调用状态监控
- 📄 大文件分段分析进度
- ⏱️ 各阶段耗时统计

### 2. 超时保护
- LLM 请求默认 5 分钟超时
- 可自定义超时时间
- 超时时明确提示

### 3. 彩色输出
- 不同级别使用不同颜色
- 信息层次清晰
- 易于识别错误和警告

## 安装

```bash
npm install
```

依赖已包含：
- chalk@4.1.2 (终端颜色)
- ora@5.4.1 (加载动画)

## 使用方式

### 1. 命令行使用（自动启用进度显示）

```bash
# 扫描 + AI 分析（带详细进度）
node scanner/index.js /path/to/workspace --analyze

# 扫描 + AI 分析 + 增量模式
node scanner/index.js /path/to/workspace --analyze --incremental

# 强制重跑（跳过近期分析缓存）
node scanner/index.js /path/to/workspace --analyze --force
```

### 2. 进度显示效果

#### 文件分析进度
```
🤖 开始分析仓库: example-repo
📁 共 150 个代码文件

✔ 分析进度: [██████████████████████] 65% (98/150 文件 | 预计剩余: 2分15秒)
```

#### 阶段性任务
```
  📊 分析代码结构...
  🔄 生成项目概述...
  🔍 分析核心模块...
  🌐 分析 API...
  📦 分析依赖关系...
  💾 保存报告...
```

#### 大文件分段
```
📄 大文件分段: src/main.js (8 段)
  分段分析: [██████████] 60% (3/5)
```

#### 完成提示
```
✅ 分析完成 (耗时: 3分42秒)
```

### 3. 代码中使用

```javascript
const { RepoAgent } = require('./analyzer/repo_agent')

// 使用默认进度显示
const agent = new RepoAgent({
  outputDir: './output',
  llm: {
    apiKey: 'your-api-key'
  }
})

await agent.analyze(repoPath, repoName)
```

### 4. 自定义进度显示

```javascript
// 详细模式（默认）
const agent = new RepoAgent({
  outputDir: './output',
  progress: {
    verbose: true,      // 显示所有步骤
    showSpinner: true   // 显示加载动画
  }
})

// 简洁模式
const agent = new RepoAgent({
  outputDir: './output',
  progress: {
    verbose: false,     // 只显示关键信息
    showSpinner: false  // 不显示加载动画
  }
})
```

## 性能对比

### 改进前
```
🤖 Agent: 开始分析仓库 example-repo
  📊 分析代码结构...
  📁 发现 150 个代码文件
  🔍 分析核心模块...
  🔍 已分析 5/150 个文件
  🔍 已分析 10/150 个文件
  🔍 已分析 15/150 个文件
  ...（每5个文件才显示一次）
  🌐 分析 API...
  📦 分析依赖关系...
  ✅ 分析完成
```

**问题**: 
- 每 5 个文件才显示一次，大量文件时长时间无反馈
- 大文件分析时看不到进度
- 不知道预计还要多久

### 改进后
```
🤖 开始分析仓库: example-repo
📁 共 150 个代码文件

✔ 分析进度: [██████████████████████] 13% (20/150 文件 | 预计剩余: 5分30秒)
✔ 分析进度: [██████████████████████] 27% (40/150 文件 | 预计剩余: 4分15秒)
✔ 分析进度: [██████████████████████] 40% (60/150 文件 | 预计剩余: 3分20秒)
...（每秒更新一次）
✅ 分析完成 (耗时: 5分42秒)
```

**优势**:
- 实时进度条，每秒更新
- 显示预计剩余时间
- 彩色输出，信息清晰
- 大文件分段分析进度可见

## 故障排查

### 1. 进度条不显示

**原因**: 终端不支持 ANSI 颜色码

**解决方案**:
```javascript
const agent = new RepoAgent({
  progress: {
    showSpinner: false  // 禁用动画
  }
})
```

### 2. LLM 请求超时

**错误信息**: `LLM 请求超时 (300000ms)`

**解决方案**:
```javascript
// 在 analyzer/repo_agent.js 中修改
async generateOverview(repoName, pkg, readme, analysis) {
  // ...
  try {
    return await this.llm.chatWithSystem(systemPrompt, userMsg, {
      max_tokens: 2000,
      timeout: 600000  // 增加到 10 分钟
    })
  } catch (e) {
    // ...
  }
}
```

### 3. 进度更新太频繁

**原因**: 小项目不需要高频率更新

**解决方案**:
```javascript
// 在 utils/progress_reporter.js 中修改
constructor(options = {}) {
  this.updateInterval = options.updateInterval || 5000  // 改为 5 秒
  // ...
}
```

## 配置参考

### LLM 超时配置

| 场景 | 建议超时时间 | 说明 |
|------|------------|------|
| 小项目（< 50 文件） | 120s (2分钟) | 快速完成 |
| 中等项目（50-200 文件） | 300s (5分钟) | 默认值 |
| 大项目（> 200 文件） | 600s (10分钟) | 需要更多时间 |
| 复杂项目（大文件多） | 1200s (20分钟) | 允许充分分析 |

### 进度显示配置

| 模式 | verbose | showSpinner | 适用场景 |
|------|---------|-------------|----------|
| 详细模式 | true | true | 日常使用（默认） |
| 简洁模式 | false | false | CI/CD 环境 |
| 调试模式 | true | false | 开发调试 |

## 监控和日志

### 1. 查看分析统计

分析完成后，查看 `meta.json` 获取详细耗时：

```bash
cat output/repo-docs/<repo-name>/meta.json | jq '.duration'
```

输出示例：
```json
{
  "overview": 12453,
  "modules": 185623,
  "secondPass": 45321,
  "total": 243397
}
```

### 2. 错误日志

错误信息记录在 `logs/errors-<date>.log`:

```bash
tail -f logs/errors-$(date +%Y-%m-%d).log
```

## 性能优化建议

### 1. 并发控制

对于大项目，降低并发数以减少 API 压力：

```javascript
const agent = new RepoAgent({
  concurrent: 1,  // 改为串行分析
  maxFilesPerBatch: 5
})
```

### 2. 增量分析

只分析变更的文件：

```bash
node scanner/index.js /path/to/workspace --analyze --incremental
```

### 3. 跳过近期分析

避免重复分析：

```javascript
// 在 config.js 中配置
module.exports = {
  batch: {
    skipRecentHours: 24  // 24 小时内已分析的跳过
  }
}
```

## 下一步

1. **持久化进度**: 分析中断后可恢复（TODO）
2. **Web UI**: 可视化进度面板（TODO）
3. **实时通知**: WebSocket 推送（TODO）

## 相关文档

- [完整优化说明](./progress-improvement.md)
- [API 文档](./api-reference.md)
- [配置指南](./configuration.md)

## 反馈

如有问题或建议，请提交 Issue。