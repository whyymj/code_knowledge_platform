# 功能规划路线图

> **版本**: v1.0  
> **日期**: 2026-03-05

---

## 阶段总览

```
时间线
Month 1   Month 2   Month 3   Month 4   Month 5   Month 6
|---------|---------|---------|---------|---------|---------|
[阶段1: 基础探测]
[阶段2: 深度分析]
          [阶段3: 文档体系]
                      [阶段4: AI能力]
                                [阶段5: 运营]
```

---

## 阶段一: 基础探测与分类 (已完成 ✅)

### 目标
- 完成 100+ 仓库的基础扫描
- 建立统一的仓库分类体系
- 输出首批可视化成果

### 已完成功能
- [x] 仓库扫描 (146 个仓库)
- [x] 元数据提取 (package.json, README)
- [x] 分类处理 (业务域、技术栈)
- [x] 数据存储 (SQLite, JSON, Markdown)

### 产出
- `output/repos.db` - 数据库
- `output/repos.json` - JSON
- `output/reports/` - 清单报告

---

## 阶段二: 深度分析与知识提取 (待开发)

### 目标
- 完成核心域的深度分析
- 建立领域知识图谱
- 提取可复用的代码模式

### 计划功能

#### 2.1 入口点识别
```javascript
// 功能: 识别项目入口文件
// 输出: 入口清单
{
  "bgm_operate": ["src/main.js", "src/App.vue"],
  "h5_user": ["pages/index.vue", "main.js"]
}
```

#### 2.2 API 路由映射
```javascript
// 功能: 解析路由定义
// 输出: API 图谱
{
  "GET /api/user": "src/api/user.js",
  "POST /api/order": "src/api/order.js"
}
```

#### 2.3 依赖关系图
```javascript
// 功能: 分析 import 关系
// 输出: 依赖图
{
  "repo": "bgm_operate",
  "deps": ["vue", "vue-router", "pinia", "axios"]
}
```

#### 2.4 数据流分析
```javascript
// 功能: 追踪数据变化
// 输出: 数据流图
```

### 开发任务

| 任务 | 优先级 | 工作量 |
|------|--------|--------|
| 入口点识别器 | P1 | 2 天 |
| API 路由解析器 | P1 | 3 天 |
| 依赖分析器 | P1 | 2 天 |
| 数据流追踪器 | P2 | 5 天 |

---

## 阶段三: 文档体系构建 (待开发)

### 目标
- 建立多级文档架构
- 实现文档自动生成
- 形成文档维护规范

### 计划功能

#### 3.1 API 文档自动生成
```
输入: 源代码
 ↓
解析: @api annotations / JSDoc
 ↓
输出: OpenAPI / Swagger 文档
```

#### 3.2 架构图生成
```
输入: 代码结构
 ↓
分析: 组件关系
 ↓
输出: Mermaid / C4 图
```

#### 3.3 README 自动同步
```
输入: package.json 变更
 ↓
生成: README 更新
 ↓
提交: Git PR
```

### 文档结构

```
docs/
├── L1-overview/      # 公司级
│   └── business-landscape.md
├── L2-domains/       # 业务域级
│   └── {domain}/
│       └── README.md
├── L3-systems/       # 仓库级
│   └── {repo}/
│       ├── README.md
│       ├── api/
│       └── architecture/
└── L4-implementation/ # 代码级
    └── conventions/
```

---

## 阶段四: AI 自动化能力建设 (待开发)

### 目标
- 建立需求分析 AI 助手
- 实现影响分析自动化
- 形成代码生成能力

### 计划功能

#### 4.1 需求分析助手
```
用户输入: 需求描述
 ↓
AI 理解: 领域识别、实体抽取
 ↓
知识检索: 相关代码、历史需求
 ↓
影响分析: 变更范围、风险评估
 ↓
输出: 分析报告
```

#### 4.2 影响分析引擎
```
代码变更: PR diff
 ↓
依赖分析: import/call 图
 ↓
影响计算: 直接+间接影响
 ↓
风险评级: L0-L4
 ↓
输出: 影响报告 + 通知
```

#### 4.3 代码生成助手
```
需求输入: 功能描述
 ↓
模式匹配: 检索相似代码
 ↓
框架生成: 脚手架代码
 ↓
逻辑填充: 业务代码
 ↓
输出: 可运行代码
```

### AI 能力分级

| 等级 | 能力 | 时间 |
|------|------|------|
| Level 1 | 检索增强 (语义搜索) | Week 10-12 |
| Level 2 | 分析辅助 (需求分析) | Week 13-15 |
| Level 3 | 生成辅助 (代码生成) | Week 16-18 |
| Level 4 | 自动化 (全流程) | 未来 |

---

## 阶段五: 运营与持续优化 (待开发)

### 目标
- 建立知识库维护机制
- 形成反馈闭环
- 持续优化 AI 能力

### 计划功能

#### 5.1 增量扫描
- Git Webhook 监听
- 代码变更自动触发
- 增量更新知识库

#### 5.2 质量监控
- 文档覆盖率统计
- 知识新鲜度检测
- AI 准确率评估

#### 5.3 Web UI
- 仓库检索
- 知识浏览
- AI 问答入口

---

## 优先开发任务

### 短期 (1-2 周)

| 任务 | 输入 | 输出 |
|------|------|------|
| 入口点识别 | 源代码 | 入口文件清单 |
| API 路由解析 | Vue Router | API 清单 |
| 依赖分析 | package.json | 依赖图 |
| SQLite 查询 API | - | HTTP 接口 |

### 中期 (1 个月)

| 任务 | 输入 | 输出 |
|------|------|------|
| API 文档生成 | 源代码 | OpenAPI |
| 架构图生成 | 代码结构 | Mermaid |
| 需求分析助手 | 需求文本 | 影响分析 |
| Web UI 基础 | - | 搜索界面 |

### 长期 (3 个月)

| 任务 | 输入 | 输出 |
|------|------|------|
| 代码生成 | 需求描述 | 代码框架 |
| 智能问答 | 用户问题 | 知识回答 |
| 自动维护 | Git 变更 | 增量更新 |

---

## 技术债务

| 类型 | 描述 | 优先级 |
|------|------|--------|
| LLM 集成 | 当前 API Key 可能失效 | 高 |
| 错误处理 | 扫描异常捕获不完整 | 中 |
| 性能优化 | 大仓库扫描速度 | 中 |
| 测试覆盖 | 单元测试缺失 | 低 |

---

## 贡献指南

### 添加新的提取器

```javascript
// extractors/java_extractor.js
class JavaExtractor {
  extract(dir) {
    // 1. 读取 pom.xml
    // 2. 提取依赖
    // 3. 返回元数据
  }
}
```

### 添加新的分类器

```javascript
// scanner/classifier.js
class Classifier {
  classifyDomain(repoName) {
    if (repoName.startsWith('new_prefix')) {
      return '新业务域'
    }
    // ...
  }
}
```

### 添加新的分析器

```javascript
// analyzer/api_analyzer.js
class APIAnalyzer {
  analyze(repoPath) {
    // 分析 API 路由
  }
}
```

---

**更新日期**: 2026-03-05
