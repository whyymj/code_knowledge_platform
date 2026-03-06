# 快速开始指南

> 5 分钟快速上手代码知识平台

---

## 1. 安装依赖

```bash
cd code-knowledge-platform
npm install
```

## 2. 配置 LLM Provider

### 方案 A: 使用 OpenAI (推荐)

```bash
# 复制配置文件
cp .env.example .env

# 编辑 .env，添加以下内容
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-your-key-here
```

### 方案 B: 使用本地模型 (免费)

```bash
# 安装 Ollama
curl -fsSL https://ollama.com/install.sh | sh

# 拉取模型
ollama pull llama2

# 启动服务
ollama serve

# 配置 .env
LLM_PROVIDER=custom
CUSTOM_BASE_URL=http://localhost:11434/v1
CUSTOM_MODEL=llama2
```

### 方案 C: 使用 Anthropic Claude

```bash
# 编辑 .env
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-your-key-here
```

## 3. 测试 LLM 连接

```bash
npm run test:llm
```

看到 ✅ Response received! 表示配置成功。

## 4. 扫描仓库

```bash
# 仅扫描 (快速)
node scanner/index.js /path/to/your/workspace

# 扫描 + AI 分析
node scanner/index.js /path/to/your/workspace --analyze

# 增量分析 (仅分析变更文件)
node scanner/index.js /path/to/your/workspace --analyze --incremental
```

## 5. 查看结果

```bash
# SQLite 数据库
sqlite3 output/repos.db "SELECT * FROM repos LIMIT 5;"

# JSON 文件
cat output/repos.json | jq '.[0]'

# Markdown 报告
cat output/reports/inventory.md

# AI 分析报告
ls output/repo-docs/
```

## 6. 常用命令

```bash
# 扫描所有仓库
npm run scan

# 分析单个仓库
npm run analyze:one -- /path/to/repo repo-name

# 批量二轮分析
npm run batch:second-pass

# 运行测试
npm test
```

---

## 下一步

- 📖 阅读完整文档: [README.md](../README.md)
- 🤖 LLM 配置详解: [docs/llm-providers.md](llm-providers.md)
- 🗺️ 功能规划: [ROADMAP.md](../ROADMAP.md)

---

**遇到问题？**

1. 检查 `.env` 配置是否正确
2. 确认 API Key 是否有效
3. 查看错误日志
4. 参考 [故障排查](llm-providers.md#故障排查)