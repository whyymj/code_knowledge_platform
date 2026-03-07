# 进度显示优化说明

## 问题分析

### 1. 原有代码的进度显示问题

#### 问题 1: 文件分析进度间隔过长
- **位置**: `analyzer/repo_agent.js:489`
- **代码**:
  ```javascript
  if (completedCount % 5 === 0 || completedCount === files.length) {
    console.log(`  🔍 已分析 ${completedCount}/${files.length} 个文件`)
  }
  ```
- **问题**: 每 5 个文件才输出一次进度，大量文件时长时间无反馈

#### 问题 2: 大文件分析无进度提示
- **位置**: `analyzer/repo_agent.js:832-840`
- **问题**: 大文件分段分析时，用户看到"正在分析第X段"，但没有实时进度条

#### 问题 3: LLM 调用无超时提示
- **位置**: `llm/client.js:28-38`
- **问题**: API 调用时间长时，用户不知道是正常处理还是卡住

#### 问题 4: 整体分析进度不够直观
- **位置**: `scanner/index.js:100-152`
- **问题**: 没有仓库级别的进度展示

## 解决方案

### 1. 新增 ProgressReporter 类

**文件**: `utils/progress_reporter.js`

#### 功能特性

1. **实时进度条**
   - 文件分析时显示进度条和百分比
   - 预计剩余时间（ETA）
   - 彩色输出提升可读性

2. **阶段性任务提示**
   - 仓库分析启动提示
   - 各个分析步骤提示（代码结构、API、依赖等）
   - 大文件分段分析进度

3. **LLM 调用监控**
   - 开始/完成提示
   - 调用耗时统计

4. **错误/警告高亮**
   - 不同颜色区分不同级别信息

#### 使用示例

```javascript
const ProgressReporter = require('../utils/progress_reporter')

// 初始化
const progress = new ProgressReporter({
  verbose: true,      // 显示详细信息
  showSpinner: true   // 显示加载动画
})

// 开始仓库分析
progress.startRepo(repoName, totalFiles)

// 更新文件分析进度（会自动显示进度条）
progress.updateFileProgress(current, total)

// 显示阶段性任务
progress.step('📊 分析代码结构...')

// LLM 调用
progress.startLLMCall('生成项目概述')
const result = await llm.call()
progress.finishLLMCall('项目概述生成', duration)

// 完成分析
progress.finishFileProgress()
```

### 2. LLM Client 超时机制

**文件**: `llm/client.js`

#### 改进内容

```javascript
// 新增带超时的请求方法
requestWithTimeout(endpoint, payload, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`LLM 请求超时 (${timeout}ms)`))
    }, timeout)

    this.request(endpoint, payload)
      .then(result => {
        clearTimeout(timer)
        resolve(result)
      })
      .catch(error => {
        clearTimeout(timer)
        reject(error)
      })
  })
}
```

#### 配置方式

```javascript
// 在 repo_agent.js 中使用
await this.llm.chatWithSystem(systemPrompt, userMsg, {
  max_tokens: 2000,
  timeout: 300000  // 5分钟超时
})
```

### 3. 集成到现有代码

#### analyzer/repo_agent.js 修改

1. **引入 ProgressReporter**
   ```javascript
   const ProgressReporter = require('../utils/progress_reporter')
   ```

2. **在构造函数中初始化**
   ```javascript
   constructor(options = {}) {
     // ...
     this.progress = new ProgressReporter(options.progress || {})
   }
   ```

3. **替换所有 console.log 为 progress 方法**

   **Before**:
   ```javascript
   console.log(`  📊 分析代码结构...`)
   ```

   **After**:
   ```javascript
   this.progress.step('📊 分析代码结构...')
   ```

4. **实时更新文件分析进度**
   ```javascript
   this.progress.updateFileProgress(completedCount, files.length)
   ```

5. **大文件分段进度**
   ```javascript
   this.progress.startLargeFile(file.path, segments.length)
   this.progress.updateSegmentProgress(i + 1, segments.length)
   ```

#### scanner/index.js 修改

添加仓库级别的整体进度提示：

```javascript
// 每 5 个仓库显示一次整体进度
if (doAnalyze && (i + 1) % 5 === 0) {
  const percent = Math.floor(((i + 1) / repos.length) * 100)
  console.log(`  📊 整体进度: ${percent}% (${i + 1}/${repos.length} 仓库)`)
}
```

### 4. 进度展示效果

#### 文件分析进度
```
🤖 开始分析仓库: example-repo
📁 共 150 个代码文件

⠋ 分析进度: [██████████████████████] 65% (98/150 文件 | 预计剩余: 2分15秒)
```

#### 大文件分段分析
```
📄 大文件分段: src/main.js (8 段)
  分段分析: [██████████] 60% (3/5)
```

#### 阶段性任务
```
  📊 分析代码结构...
  🔄 生成项目概述...
     ✓ 项目概述生成 (12秒)
  🔍 分析核心模块...
```

#### 完成提示
```
  ✅ 分析完成 (耗时: 3分42秒)
```

## 配置选项

### ProgressReporter 配置

```javascript
new ProgressReporter({
  verbose: true,       // 显示详细信息（默认: true）
  showSpinner: true    // 显示加载动画（默认: true）
})
```

### 简洁模式

```javascript
// 只显示关键信息
const progress = new ProgressReporter({
  verbose: false,
  showSpinner: false
})
```

### 静默模式

```javascript
// 几乎不输出，适合 CI/CD
const progress = new ProgressReporter({
  verbose: false,
  showSpinner: false
})
```

## 安装依赖

```bash
npm install chalk ora --save
```

- **chalk**: 终端颜色输出
- **ora**: 终端加载动画

## 性能影响

- **进度更新间隔**: 默认 1 秒（`updateInterval = 1000`）
- **额外开销**: < 1% CPU（仅用于进度计算和渲染）
- **内存占用**: < 1MB（仅存储进度状态）

## 兼容性

- Node.js >= 14
- 支持 Windows、macOS、Linux
- 终端需要支持 ANSI 颜色码

## 后续优化建议

1. **持久化进度**: 分析中断后可恢复
2. **Web UI**: 提供可视化进度面板
3. **实时通知**: WebSocket 推送进度到前端
4. **性能分析**: 记录各阶段耗时，识别瓶颈

## 使用示例

### 命令行使用

```bash
# 默认模式（详细进度）
node scanner/index.js /path/to/workspace --analyze

# 静默模式（只输出错误）
node scanner/index.js /path/to/workspace --analyze --silent
```

### 代码中使用

```javascript
const { RepoAgent } = require('./analyzer/repo_agent')

const agent = new RepoAgent({
  outputDir: './output',
  progress: {
    verbose: true,
    showSpinner: true
  }
})

await agent.analyze(repoPath, repoName)
```

## 问题排查

### 进度条不显示

1. 检查终端是否支持 ANSI 颜色
2. 尝试 `showSpinner: false`
3. 确保输出未被重定向到文件

### 超时问题

```javascript
// 增加超时时间
await this.llm.chatWithSystem(systemPrompt, userMsg, {
  timeout: 600000  // 10分钟
})
```

### 性能问题

```javascript
// 降低更新频率
const progress = new ProgressReporter({
  updateInterval: 5000  // 5秒更新一次
})
```