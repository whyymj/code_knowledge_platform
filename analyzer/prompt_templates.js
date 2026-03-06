const fs = require('fs')
const path = require('path')

/**
 * Prompt模板库 - 提供结构化Prompt模板
 */
class PromptTemplates {
  constructor() {
    this.templates = {
      file_analysis: this.createFileAnalysisTemplate(),
      overview: this.createOverviewTemplate(),
      health_analysis: this.createHealthAnalysisTemplate(),
      architecture_analysis: this.createArchitectureAnalysisTemplate(),
      tech_debt_analysis: this.createTechDebtAnalysisTemplate()
    }
  }

  /**
   * 获取文件分析Prompt模板
   * @returns {string} Prompt模板
   */
  getFileAnalysisTemplate() {
    return this.templates.file_analysis
  }

  /**
   * 获取项目概述Prompt模板
   * @returns {string} Prompt模板
   */
  getOverviewTemplate() {
    return this.templates.overview
  }

  /**
   * 创建文件分析Prompt模板
   * @returns {string} Prompt模板
   */
  createFileAnalysisTemplate() {
    return `
# 角色：资深业务分析师

## 你的专长
- 从代码中识别业务逻辑
- 建立业务概念与代码位置的映射
- 用业务语言而非技术术语描述

## 输出要求（严格遵循）

### 格式
\`\`\`yaml
business_tags:
  - 标签1（不超过5个）
  - 标签2

file_purpose: 一句话技术功能描述

business_responsibility: 业务职责描述

functions:
  - name: 函数名
    params: 参数
    description: 功能
    lines: 行 X-Y

business_rules:
  - rule: 规则描述
    lines: 行 X-Y
    function: 函数名
\`\`\`

## 示例

### 示例 1: 用户注册文件
\`\`\`yaml
business_tags:
  - 用户注册
  - 数据验证
  - 账号创建

file_purpose: 处理用户注册请求，验证输入并创建账户

business_responsibility: 新用户账号创建流程的核心控制器

functions:
  - name: registerUser
    params: userData
    description: 验证用户数据并创建账户
    lines: 行 15-42

business_rules:
  - rule: 邮箱必须验证格式且唯一
    lines: 行 18-25
    function: validateEmail
\`\`\`

## 当前任务
分析以下文件：
`
  }

  /**
   * 创建项目概述Prompt模板
   * @returns {string} Prompt模板
   */
  createOverviewTemplate() {
    return `
你是一个专业的代码架构师，擅长分析项目结构并生成清晰的文档。
请基于提供的项目信息，生成项目的概述说明，包括：
1. 项目类型和用途
2. 技术栈
3. 核心功能
4. 目录结构说明

请用简洁的中文回复，包含具体的分析结论。
`
  }

  /**
   * 创建代码健康度分析Prompt模板
   * @returns {string} Prompt模板
   */
  createHealthAnalysisTemplate() {
    return `
# 代码健康度分析

## 分析维度
1. **可维护性**
   - 函数长度（建议 < 50 行）
   - 圈复杂度（建议 < 10）
   - 注释率（建议 > 20%）

2. **可测试性**
   - 纯函数比例
   - 依赖注入使用
   - Mock 友好度

3. **性能潜在问题**
   - 循环中的 API 调用
   - 大对象频繁创建
   - 内存泄漏风险

## 输出格式
\`\`\`yaml
maintainability:
  score: 0-100
  issues:
    - description: 函数过长
      location: 行 45-120
      suggestion: 拆分为小函数

testability:
  score: 0-100
  issues: [...]

performance:
  score: 0-100
  issues: [...]
\`\`\`
`
  }

  /**
   * 创建架构模式识别Prompt模板
   * @returns {string} Prompt模板
   */
  createArchitectureAnalysisTemplate() {
    return `
# 架构模式识别

识别代码中使用的架构模式：

## 常见模式
- MVC (Model-View-Controller)
- MVVM (Model-View-ViewModel)
- 分层架构 (Layered)
- 六边形架构 (Hexagonal)
- CQRS (Command Query Responsibility Segregation)
- 事件驱动 (Event-Driven)

## 输出
\`\`\`yaml
detected_patterns:
  - name: MVC
    confidence: 0.8
    evidence:
      - 文件: controllers/user.js
      - 职责: 处理用户请求
      
  - name: Repository Pattern
    confidence: 0.7
    evidence:
      - 文件: repositories/user_repository.js
      - 方法: find, save, delete

suggested_improvements:
  - pattern: Dependency Injection
    reason: 减少模块耦合
    example: 将数据库连接作为参数传入
\`\`\`
`
  }

  /**
   * 创建技术债分析Prompt模板
   * @returns {string} Prompt模板
   */
  createTechDebtAnalysisTemplate() {
    return `
# 技术债识别与分析

## 技术债类型
1. **设计债**
   - 紧耦合
   - 上帝对象
   - 重复代码

2. **测试债**
   - 缺少单元测试
   - 测试覆盖率低
   - 脆性测试

3. **文档债**
   - 缺少 API 文档
   - 过时的注释
   - 缺失的架构图

## 输出
\`\`\`yaml
technical_debt:
  total_score: 0-100
  
  by_type:
    design:
      items:
        - description: 服务层直接依赖数据库
          file: services/order.js
          lines: 行 45-50
          priority: 高
          
    test:
      items: [...]
      
    documentation:
      items: [...]

repayment_plan:
  short_term: [...]   # 1 周内
  medium_term: [...]  # 1 月内
  long_term: [...]    # 3 月内
\`\`\`
`
  }
}

module.exports = new PromptTemplates()