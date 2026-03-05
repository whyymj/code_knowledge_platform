# 大量仓库分析 - 防卡顿优化说明

> 创建时间: 2026-03-05

---

## 一、问题分析

大量仓库分析时可能导致电脑卡顿的原因：

| 类型 | 原因 |
|------|------|
| **内存** | 单仓库 report.modules 可能很大；buildChunks 一次性加载多文件内容 |
| **CPU** | 连续 LLM 调用、大字符串处理，事件循环无喘息 |
| **磁盘 I/O** | 频繁读写大文件（如 01-files-analysis 上万行） |
| **网络** | 并发请求过多可能占满连接 |

---

## 二、优化措施

### 2.1 近期跳过（避免重复分析）

在 `config.js` 中设置 `batch.skipRecentHours`（如 24），24 小时内已分析的仓库将自动跳过，节省 LLM 调用与时间。使用 `--force` 可强制重跑。

```javascript
batch: {
  skipRecentHours: 24,   // 0 表示不跳过
  ...
}
```

### 2.2 仓库间延迟

在 `config.js` 中增加 `batch.delayBetweenRepos`（毫秒），每个仓库分析完成后等待再处理下一个，让 CPU、内存有时间释放。

```javascript
batch: {
  delayBetweenRepos: 2000,   // 仓库间延迟 ms
  delayBetweenChunks: 500    // 首轮 chunk 间延迟 ms
}
```

### 2.3 Chunk 间延迟

首轮分析时，每个 LLM chunk 调用后增加短暂延迟，避免事件循环长时间被占用。

### 2.4 报告拆分策略

使用 `splitReport: 'section-by-dir'` 按目录拆分 01-files，避免单文件过大（如 9000+ 行）。

### 2.5 及时释放内存

- 每个仓库分析完成后，显式解除对 report 大对象的引用
- 二轮分析从磁盘加载，不依赖首轮 report 常驻内存

---

## 三、使用建议

```bash
# 大量仓库时建议
node scanner/index.js /path/to/workspace --analyze

# config.js 中设置
batch: { delayBetweenRepos: 2000, delayBetweenChunks: 500 }
splitReport: 'section-by-dir'  # 大仓库按目录拆分报告
```

---

## 四、配置说明

`config.js` 中 `batch` 与 `analyzer`：

```javascript
batch: {
  skipRecentHours: 24,        // 近期已分析跳过，0 表示不跳过
  delayBetweenRepos: 2000,   // 仓库间延迟，0 表示不延迟
  delayBetweenChunks: 500    // 首轮 chunk 间延迟
},
analyzer: {
  splitReport: 'section-by-dir'  // 大仓库建议按目录拆分，避免单文件过大
}
```
