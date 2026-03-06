# 从 v1.0 迁移到 v2.0 指南

> 本指南帮助现有用户从单一 Minimax Provider 迁移到多 Provider 架构

---

## 变更概述

v2.0 最大的变化是支持多种 LLM Provider，但保持了向后兼容。

---

## 迁移步骤

### 1. 更新代码

```bash
git pull
npm install
```

### 2. 更新配置文件

#### 方案 A: 继续使用 Minimax

如果你已经配置了 Minimax API Key，无需修改配置，系统会自动识别。

只需确认 `.env` 文件中有:

```bash
MINIMAX_API_KEY=your-existing-key
MINIMAX_GROUP_ID=your-group-id
```

可选：明确指定使用 Minimax:

```bash
LLM_PROVIDER=minimax
```

#### 方案 B: 切换到 OpenAI

```bash
# 编辑 .env 文件
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-your-openai-key
```

#### 方案 C: 使用本地模型

```bash
# 安装 Ollama
curl -fsSL https://ollama.com/install.sh | sh
ollama pull llama2
ollama serve

# 配置 .env
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:11434/v1
CUSTOM_MODEL=llama2
```

### 3. 测试配置

```bash
# 测试 LLM 连接
npm run test:llm

# 或指定 provider
npm run test:llm minimax
npm run test:llm openai
```

---

## 代码变更

### 如果你在代码中直接使用 LLMClient

#### v1.0 写法

```javascript
const LLMClient = require('./llm/client')
const client = new LLMClient() // 默认使用 Minimax
```

#### v2.0 写法

```javascript
const LLMClient = require('./llm/client')

// 方式 1: 使用默认 provider (从环境变量读取)
const client = new LLMClient()

// 方式 2: 明确指定 provider
const client = new LLMClient({ provider: 'minimax' })

// 方式 3: 指定 provider 和模型
const client = new LLMClient({ 
  provider: 'openai',
  model: 'gpt-4-turbo-preview'
})
```

### API 接口保持不变

```javascript
// 这些方法完全兼容
await client.chat(messages, options)
await client.chatWithSystem(system, userMsg, options)
```

---

## 配置文件变更

### config.js

#### v1.0

```javascript
llm: {
  provider: 'minimax',
  model: 'MiniMax-M2.5',
  maxConcurrentAnalysis: 3,
  maxFileTokens: 6000
}
```

#### v2.0

```javascript
llm: {
  provider: process.env.LLM_PROVIDER || 'openai',
  model: process.env.LLM_MODEL, // 可选
  
  openai: { ... },
  anthropic: { ... },
  minimax: { ... },
  custom: { ... },
  
  maxConcurrentAnalysis: 3,
  maxFileTokens: 6000
}
```

**注意**: 建议使用环境变量配置，而不是直接修改 config.js

---

## 环境变量变更

### v1.0

```bash
MINIMAX_API_KEY=xxx
MINIMAX_GROUP_ID=xxx
```

### v2.0

```bash
# Provider 选择
LLM_PROVIDER=minimax

# Minimax 配置 (保持不变)
MINIMAX_API_KEY=xxx
MINIMAX_GROUP_ID=xxx

# 可选：指定模型
MINIMAX_MODEL=MiniMax-M2.5
```

---

## 常见问题

### Q: 我的 Minimax 配置会失效吗？

**A**: 不会。v2.0 完全向后兼容。如果你没有设置 `LLM_PROVIDER`，系统会尝试从现有的 Minimax 配置中读取。

### Q: 原有的扫描命令需要修改吗？

**A**: 不需要。所有命令保持不变:

```bash
node scanner/index.js /path/to/workspace --analyze
```

### Q: 如何切换 Provider？

**A**: 只需修改 `.env` 文件中的 `LLM_PROVIDER` 值:

```bash
# 切换到 OpenAI
LLM_PROVIDER=openai

# 切换到 Anthropic
LLM_PROVIDER=anthropic

# 切换到 Minimax
LLM_PROVIDER=minimax
```

### Q: 如何同时使用多个 Provider？

**A**: 可以在代码中创建不同的 client 实例:

```javascript
const openaiClient = new LLMClient({ provider: 'openai' })
const minimaxClient = new LLMClient({ provider: 'minimax' })
```

### Q: 本地模型效果如何？

**A**: 本地模型 (如 Llama2) 在代码分析任务上效果不错，特别适合:
- 离线环境
- 数据隐私要求高的场景
- 成本敏感的项目

但与 GPT-4 相比，理解深度可能略有不足。

---

## 性能和成本对比

| 场景 | v1.0 (Minimax) | v2.0 推荐 |
|------|----------------|-----------|
| 快速扫描 | MiniMax-M2.5 | gpt-3.5-turbo |
| 深度分析 | MiniMax-M2.5 | gpt-4-turbo / claude-3.5-sonnet |
| 离线环境 | ❌ 不支持 | ✅ Ollama 本地模型 |
| 成本优化 | 💰 中等成本 | 💰-💰💰💰 灵活选择 |

---

## 下一步

1. ✅ 更新代码和依赖
2. ✅ 配置 `.env` 文件
3. ✅ 测试 LLM 连接
4. ✅ 运行扫描验证

---

## 获取帮助

- 📖 [LLM Provider 配置指南](llm-providers.md)
- 📖 [快速开始指南](quick-start.md)
- 🐛 遇到问题？查看 [故障排查](llm-providers.md#故障排查)

---

**维护**: 代码知识治理项目组  
**更新**: 2026-03-06