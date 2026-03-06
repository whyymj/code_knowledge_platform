const path = require('path')

module.exports = {
  // 扫描根目录
  root: process.argv[2] || process.cwd(),
  
  // GitLab 域名过滤
  teamDomains: [
    'gitlab-team.smzdm.com',
    'gitlab-team.zdm.net'
  ],
  
  // 排除目录
  excludeDirs: [
    'node_modules',
    '.git',
    'dist',
    'build',
    '__pycache__',
    '.venv',
    'vendor'
  ],
  
  // 文档存储目录 (每个仓库一个文件夹)
  docs: path.join(__dirname, 'docs'),
  
  // 数据库 (可选，保留但不使用)
  db: {
    path: path.join(__dirname, 'output/repos.db')
  },
  
  // 输出
  output: {
    json: path.join(__dirname, 'output/repos.json'),
    report: path.join(__dirname, 'output/reports'),
    repoDocs: path.join(__dirname, 'output/repo-docs')
  },
  
  // AI 分析配置（0 或 null 表示不限制，确保不遗漏任何代码）
  analyzer: {
    maxFiles: 0,        // 0=不限制，分析全部文件
    maxFileSize: 0,     // 0=不限制，包含大文件（超长文件会分段发送）
    maxFilesPerBatch: 10,
    outputFormat: 'md',  // 'md'=仅 Markdown | 'both'=MD + JSON
    splitReport: 'section'  // false=单文件 | 'section'=按章节拆分 | 'section-by-dir'=按目录拆分
  },
  
  // LLM 配置 - 仅使用 MiniMax
  llm: {
    model: process.env.MINIMAX_MODEL || 'MiniMax-M2.5',
    apiKey: process.env.MINIMAX_API_KEY,
    baseUrl: process.env.MINIMAX_BASE_URL || 'https://api.minimax.chat',
    groupId: process.env.MINIMAX_GROUP_ID,
    maxConcurrentAnalysis: 3,   // 并发分析文件数
    maxFileTokens: 6000         // 单文件 token 上限（超过则拆分）
  },

  // 批量分析防卡顿
  batch: {
    delayBetweenRepos: 2000,   // 仓库间延迟 ms，让 CPU/内存释放
    delayBetweenChunks: 500,   // 首轮 chunk 间延迟 ms
    skipRecentHours: 24,       // 24 小时内已分析的仓库跳过，0 表示不跳过
    timeoutMs: 60000           // 任务超时时间 ms
  },

  // 二轮分析：基于首轮报告做深度分析（流程、风险、优化）
  secondPass: {
    enabled: true,
    autoRun: true,
    dimensions: ['flow', 'risk', 'optimization'],
    maxContextChars: 80000,
    summaryStrategy: 'overview+index+sample',
    dimensionOrder: null,
    retryOnFail: 1,
    retryDelayMs: 1000,
    retryMaxDelayMs: 10000,
    preferJsonInput: true
  }
}
