/**
 * 代码分析器模块
 * 用于扫描仓库结构、提取代码文件、统计信息、检测入口点和 API 路由
 */

const fs = require('fs')
const path = require('path')

/** 支持的代码文件扩展名 -> 语言类型映射 */
const CODE_EXTENSIONS = {
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.vue': 'vue',
  '.py': 'python',
  '.java': 'java',
  '.go': 'go',
  '.rb': 'ruby',
  '.php': 'php',
  '.cs': 'csharp',
  '.cpp': 'cpp',
  '.c': 'c',
  '.rs': 'rust',
  '.swift': 'swift',
  '.kt': 'kotlin'
}

/** 文档类文件扩展名（用于目录结构展示） */
const DOC_EXTENSIONS = ['.md', '.txt', '.json', '.yaml', '.yml', '.xml', '.toml']

/** 扫描时忽略的目录 */
const IGNORE_DIRS = [
  'node_modules', '.git', 'dist', 'build', 'coverage',
  '__pycache__', '.venv', 'vendor', '.idea', '.vscode',
  'public', 'static', 'assets', 'images', 'fonts'
]

/** 扫描时忽略的单个文件 */
const IGNORE_FILES = [
  '.DS_Store', 'package-lock.json', 'yarn.lock',
  'pnpm-lock.yaml', 'composer.lock', 'Gemfile.lock'
]

/**
 * 代码分析器类
 * 提供仓库结构分析、代码文件收集、统计信息、入口点检测等功能
 */
class CodeAnalyzer {
  /**
   * @param {Object} options - 配置项
   * @param {number} options.maxFileSize - 单文件最大字节数，0 表示不限制
   * @param {number} options.maxFiles - 返回的最大文件数量，0 表示不限制
   * @param {string[]} options.ignoreDirs - 忽略的目录
   * @param {string[]} options.ignoreFiles - 忽略的文件
   */
  constructor(options = {}) {
    this.maxFileSize = (options.maxFileSize && options.maxFileSize > 0) ? options.maxFileSize : Infinity
    this.maxFiles = (options.maxFiles && options.maxFiles > 0) ? options.maxFiles : Infinity
    this.ignoreDirs = options.ignoreDirs || IGNORE_DIRS
    this.ignoreFiles = options.ignoreFiles || IGNORE_FILES
  }

  /**
   * 分析仓库，返回结构、文件列表和统计信息
   * @param {string} repoPath - 仓库根路径
   * @returns {Object} { structure, files, totalFiles, stats }
   */
  analyze(repoPath) {
    const structure = this.getFileStructure(repoPath)
    const files = this.getCodeFiles(repoPath)
    
    return {
      structure,
      files: this.maxFiles === Infinity ? files : files.slice(0, this.maxFiles),
      totalFiles: files.length,
      stats: this.getStats(repoPath)
    }
  }

  /**
   * 递归获取目录树结构（仅包含代码和文档文件）
   * @param {string} repoPath - 目录路径
   * @returns {Object|null} 树形结构 { name, type, children, ext?, lang? }
   */
  getFileStructure(repoPath) {
    try {
      const entries = fs.readdirSync(repoPath, { withFileTypes: true })
      const structure = {
        name: path.basename(repoPath),
        type: 'dir',
        children: []
      }
      
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        if (this.ignoreDirs.includes(entry.name)) continue
        
        const fullPath = path.join(repoPath, entry.name)
        
        if (entry.isDirectory()) {
          const child = this.getFileStructure(fullPath)
          if (child && child.children.length > 0) {
            structure.children.push(child)
          }
        } else {
          const ext = path.extname(entry.name).toLowerCase()
          if (CODE_EXTENSIONS[ext] || DOC_EXTENSIONS.includes(ext)) {
            structure.children.push({
              name: entry.name,
              type: 'file',
              ext: ext,
              lang: CODE_EXTENSIONS[ext] || 'unknown'
            })
          }
        }
      }
      
      return structure
    } catch {
      return null
    }
  }

  /**
   * 递归收集所有代码文件（路径、语言、大小）
   * @param {string} repoPath - 仓库根路径
   * @returns {Array} 文件信息数组，按 maxFileSize 过滤
   */
  getCodeFiles(repoPath) {
    const files = []
    
    const scan = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        
        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue
          if (this.ignoreDirs.includes(entry.name)) continue
          if (this.ignoreFiles.includes(entry.name)) continue
          
          const fullPath = path.join(dir, entry.name)
          
          if (entry.isDirectory()) {
            scan(fullPath)
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            const relativePath = path.relative(repoPath, fullPath)
            
            if (CODE_EXTENSIONS[ext]) {
              const stat = fs.statSync(fullPath)
              if (stat.size <= this.maxFileSize) {
                files.push({
                  path: relativePath,
                  fullPath: fullPath,
                  ext: ext,
                  lang: CODE_EXTENSIONS[ext],
                  size: stat.size
                })
              }
            }
          }
        }
      } catch {
        // 忽略权限错误
      }
    }
    
    scan(repoPath)
    return files
  }

  /**
   * 统计仓库代码：总文件数、总行数、按语言分布
   * @param {string} repoPath - 仓库根路径
   * @returns {Object} { totalFiles, totalLines, byLanguage }
   */
  getStats(repoPath) {
    const stats = {
      totalFiles: 0,
      totalLines: 0,
      byLanguage: {}
    }
    
    const count = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        
        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue
          if (this.ignoreDirs.includes(entry.name)) continue
          
          const fullPath = path.join(dir, entry.name)
          
          if (entry.isDirectory()) {
            count(fullPath)
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            const lang = CODE_EXTENSIONS[ext]
            
            if (lang) {
              stats.totalFiles++
              const lines = this.countLines(fullPath)
              stats.totalLines += lines
              stats.byLanguage[lang] = (stats.byLanguage[lang] || 0) + 1
            }
          }
        }
      } catch {
        // 忽略权限错误
      }
    }
    
    count(repoPath)
    return stats
  }

  /**
   * 统计文件行数
   * @param {string} filePath - 文件路径
   * @returns {number} 行数，读取失败返回 0
   */
  countLines(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8')
      return content.split('\n').length
    } catch {
      return 0
    }
  }

  /**
   * 读取文件内容，返回完整内容
   * @param {string} filePath - 文件路径
   * @returns {Object|null} { content, truncated, totalLines }
   */
  readFileContent(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8')
      const lines = content.split('\n')
      return {
        content,
        truncated: false,
        totalLines: lines.length
      }
    } catch {
      return null
    }
  }

  /**
   * 根据框架类型获取可能的入口文件/目录
   * @param {string} repoPath - 仓库根路径
   * @param {string} framework - 框架名：Vue3/Vue2/React/Nuxt
   * @returns {string[]} 存在的入口路径列表
   */
  getEntryPoints(repoPath, framework) {
    const entryPoints = []
    
    // Vue 项目
    if (framework === 'Vue3' || framework === 'Vue2') {
      const candidates = [
        'src/main.js',
        'src/main.ts',
        'src/App.vue',
        'src/index.js',
        'src/index.ts',
        'src/entry.js',
        'src/entry.ts'
      ]
      for (const c of candidates) {
        if (fs.existsSync(path.join(repoPath, c))) {
          entryPoints.push(c)
        }
      }
    }
    
    // React 项目
    if (framework === 'React') {
      const candidates = [
        'src/index.js',
        'src/index.tsx',
        'src/App.js',
        'src/App.tsx',
        'src/main.js',
        'src/main.tsx'
      ]
      for (const c of candidates) {
        if (fs.existsSync(path.join(repoPath, c))) {
          entryPoints.push(c)
        }
      }
    }
    
    // Nuxt 项目
    if (framework === 'Nuxt') {
      entryPoints.push('pages/', 'components/', 'layouts/', 'middleware/')
    }
    
    return entryPoints
  }

  /**
   * 扫描代码中的 API 路径（正则匹配 api、/api/、/v1/ 等）
   * @param {string} repoPath - 仓库根路径
   * @returns {string[]} 去重后的 API 路径列表，最多 20 条
   */
  detectAPIs(repoPath) {
    const apis = []
    
    const scan = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        
        for (const entry of entries) {
          if (entry.isDirectory()) {
            if (!this.ignoreDirs.includes(entry.name)) {
              scan(path.join(dir, entry.name))
            }
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            const content = fs.readFileSync(path.join(dir, entry.name), 'utf8')

            // 正则匹配 api、/api/、/v1/ 等 API 路径字符串
            if (['.js', '.ts', '.jsx', '.tsx'].includes(ext)) {
              const apiMatches = content.match(/['"](api|\/api\/|\/v[0-9]+\/)[^'"]*['"]/g)
              if (apiMatches) {
                apis.push(...apiMatches.map(m => m.replace(/['"]/g, '')))
              }
            }
          }
        }
      } catch {
        // 忽略权限错误或读取失败
      }
    }

    scan(repoPath)
    return [...new Set(apis)].slice(0, 20)
  }

  /**
   * 扫描代码中的 API 路由（结构化：method、path、file）
   * 支持 Express/Koa app.METHOD、router.METHOD、Vue Router routes
   * @param {string} repoPath - 仓库根路径
   * @returns {Array<{ method: string, path: string, file: string }>}
   */
  detectAPIsDetailed(repoPath) {
    const results = []
    const scan = (dir) => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          if (entry.isDirectory()) {
            if (!this.ignoreDirs.includes(entry.name)) {
              scan(path.join(dir, entry.name))
            }
          } else {
            const ext = path.extname(entry.name).toLowerCase()
            if (!['.js', '.ts', '.jsx', '.tsx', '.vue'].includes(ext)) continue
            const fullPath = path.join(dir, entry.name)
            const relPath = path.relative(repoPath, fullPath)
            const content = fs.readFileSync(fullPath, 'utf8')
            const code = ext === '.vue' ? (content.match(/<script[^>]*>([\s\S]*?)<\/script>/i)?.[1] || '') : content

            // app.get/post/put/delete/all/use('/path', ...)
            const appMethodRe = /(?:app|router)\.(get|post|put|delete|patch|all|use)\s*\(\s*['"`]([^'"`]+)['"`]/g
            let m
            while ((m = appMethodRe.exec(code)) !== null) {
              results.push({ method: m[1].toUpperCase(), path: m[2], file: relPath })
            }
            // Vue Router: path: '/xxx' 或 path: "/xxx"
            const vueRouteRe = /path\s*:\s*['"`]([^'"`]+)['"`]/g
            while ((m = vueRouteRe.exec(code)) !== null) {
              results.push({ method: 'GET', path: m[1], file: relPath })
            }
          }
        }
      } catch {
        // ignore
      }
    }
    scan(repoPath)
    return results.slice(0, 50)
  }
}

module.exports = CodeAnalyzer
