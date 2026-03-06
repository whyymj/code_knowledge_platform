# LLM Provider 配置指南

> **版本**: v2.0  
> **更新**: 2026-03-06

---

## 概述

代码知识平台现已支持多种大模型 Provider，包括：

- **OpenAI**: GPT-4, GPT-3.5 等系列模型
- **Anthropic**: Claude 3.5 Sonnet 等系列模型
- **Minimax**: MiniMax-M2.5 等系列模型
- **Custom**: 自定义 OpenAI 兼容接口（Ollama, LocalAI, vLLM 等）

---

## 快速开始

### 1. 选择 Provider

编辑 `.env` 文件，设置 `LLM_PROVIDER`：

```bash
LLM_PROVIDER=openai  # 可选: openai | anthropic | minimax | custom
```

### 2. 配置 API Key

根据选择的 Provider，配置相应的 API Key：

```bash
# OpenAI
OPENAI_API_KEY=sk-xxxxx

# Anthropic
ANTHROPIC_API_KEY=sk-ant-xxxxx

# Minimax
MINIMAX_API_KEY=xxxxx
MINIMAX_GROUP_ID=xxxxx

# Custom
CUSTOM_API_KEY=xxxxx
```

### 3. 运行分析

```bash
node scanner/index.js /path/to/workspace --analyze
```

---

## Provider 详细配置

### OpenAI

**推荐模型**:
- `gpt-4-turbo-preview`: 最强性能，适合复杂分析
- `gpt-4`: 稳定版本
- `gpt-3.5-turbo`: 快速响应，成本较低

**配置示例**:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-xxxxx
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4-turbo-preview
```

**Azure OpenAI 配置**:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=your-azure-key
OPENAI_BASE_URL=https://your-resource.openai.azure.com/openai/deployments/your-deployment
OPENAI_MODEL=gpt-4
```

---

### Anthropic (Claude)

**推荐模型**:
- `claude-3-5-sonnet-20241022`: 最新版本，性能优秀
- `claude-3-opus-20240229`: 最强推理能力
- `claude-3-haiku-20240307`: 快速响应

**配置示例**:

```bash
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-xxxxx
ANTHROPIC_MODEL=claude-3-5-sonnet-20241022
```

---

### Minimax

**推荐模型**:
- `MiniMax-M2.5`: 最新版本

**配置示例**:

```bash
LLM_PROVIDER=minimax
MINIMAX_API_KEY=xxxxx
MINIMAX_GROUP_ID=xxxxx
MINIMAX_MODEL=MiniMax-M2.5
```

---

### Custom (OpenAI 兼容接口)

支持任何 OpenAI 兼容的 API 接口，包括：

#### Ollama (本地部署)

```bash
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:11434/v1
CUSTOM_MODEL=llama2
# Ollama 通常不需要 API Key
CUSTOM_API_KEY=ollama
```

**启动 Ollama**:

```bash
# 安装 Ollama
curl -fsSL https://ollama.com/install.sh | sh

# 拉取模型
ollama pull llama2

# 启动服务
ollama serve
```

#### LocalAI

```bash
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:8080/v1
CUSTOM_MODEL=gpt-3.5-turbo
CUSTOM_API_KEY=your-key
```

#### vLLM

```bash
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:8000/v1
CUSTOM_MODEL=meta-llama/Llama-2-7b-chat-hf
CUSTOM_API_KEY=EMPTY
```

---

## 代码中使用

### 基本用法

```javascript
const LLMClient = require('./llm/client')

// 使用默认 provider (从环境变量读取)
const client = new LLMClient()

// 指定 provider
const client = new LLMClient({ provider: 'anthropic' })

// 指定模型
const client = new LLMClient({ 
  provider: 'openai',
  model: 'gpt-4-turbo-preview'
})

// 调用
const response = await client.chatWithSystem(
  '你是一个代码分析专家',
  '分析这个文件的功能...'
)
```

### 获取支持的 Provider

```javascript
const LLMClient = require('./llm/client')

// 获取所有支持的 provider
const providers = LLMClient.getSupportedProviders()
console.log(providers) // ['openai', 'anthropic', 'minimax', 'custom']

// 获取某个 provider 的配置
const config = LLMClient.getProviderConfig('openai')
console.log(config)
```

---

## 性能对比

| Provider | 模型 | 速度 | 质量 | 成本 | 推荐场景 |
|----------|------|------|------|------|----------|
| OpenAI | gpt-4-turbo | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ | 💰💰💰 | 复杂分析 |
| OpenAI | gpt-3.5-turbo | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ | 💰 | 快速扫描 |
| Anthropic | claude-3.5-sonnet | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ | 💰💰 | 深度分析 |
| Minimax | MiniMax-M2.5 | ⭐⭐⭐⭐ | ⭐⭐⭐⭐ | 💰 | 国内服务 |
| Custom | llama2 (本地) | ⭐⭐ | ⭐⭐⭐ | 免费 | 离线环境 |

---

## 故障排查

### 1. API Key 无效

**错误**: `API Error: Invalid API key`

**解决**: 检查 `.env` 文件中的 API Key 是否正确

### 2. 网络连接失败

**错误**: `Parse error` 或 `ECONNREFUSED`

**解决**: 
- 检查网络连接
- 如果使用代理，设置 `HTTP_PROXY` 和 `HTTPS_PROXY`
- 如果使用本地模型，确认服务已启动

### 3. 模型不存在

**错误**: `Model not found`

**解决**: 检查模型名称是否正确，参考各 Provider 的模型列表

### 4. Token 超限

**错误**: `Context length exceeded`

**解决**: 
- 减小 `maxFileTokens` 配置
- 使用支持更长上下文的模型

---

## 最佳实践

### 1. 成本优化

- **快速扫描**: 使用 `gpt-3.5-turbo` 或本地模型
- **深度分析**: 使用 `gpt-4-turbo` 或 `claude-3.5-sonnet`
- **离线环境**: 使用 Ollama 本地部署

### 2. 性能优化

- 调整 `MAX_CONCURRENT_ANALYSIS` 控制并发数
- 使用 `--incremental` 模式仅分析变更文件
- 对于大仓库，分批处理

### 3. 质量保证

- 使用 `gpt-4-turbo` 或 `claude-3.5-sonnet` 获得最佳分析质量
- 定期检查分析报告质量
- 调整 `MIN_ACCURACY_THRESHOLD` 控制质量阈值

---

## 环境变量完整列表

```bash
# Provider 选择
LLM_PROVIDER=openai

# OpenAI
OPENAI_API_KEY=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4-turbo-preview

# Anthropic
ANTHROPIC_API_KEY=
ANTHROPIC_BASE_URL=https://api.anthropic.com/v1
ANTHROPIC_MODEL=claude-3-5-sonnet-20241022

# Minimax
MINIMAX_API_KEY=
MINIMAX_GROUP_ID=
MINIMAX_BASE_URL=https://api.minimax.chat/v1
MINIMAX_MODEL=MiniMax-M2.5

# Custom
CUSTOM_API_KEY=
CUSTOM_BASE_URL=http://localhost:11434/v1
CUSTOM_MODEL=llama2

# 性能配置
MAX_CONCURRENT_ANALYSIS=3
TOKEN_TIMEOUT_MS=60000

# 质量配置
MIN_ACCURACY_THRESHOLD=0.8
MIN_RELEVANCE_THRESHOLD=0.7
```

---

**维护**: 代码知识治理项目组  
**更新**: 2026-03-06