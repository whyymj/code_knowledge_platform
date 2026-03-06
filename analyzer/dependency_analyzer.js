/**
 * 依赖分析器模块
 * 解析 .js/.ts/.vue 文件中的 import/require，构建依赖图，输出 Mermaid 图
 */

const fs = require('fs')
const path = require('path')

/** 支持分析的扩展名 */
const SUPPORTED_EXT = ['.js', '.jsx', '.ts', '.tsx', '.vue']

/** 扫描时忽略的目录 */
const IGNORE_DIRS = ['node_modules', '.git', 'dist', 'build', 'coverage', '__pycache__']

/** 正则：import/require 中的路径 */
const IMPORT_RE = /import\s+(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s+)?['"]([^'"]+)['"]/g
const REQUIRE_RE = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g
const DYNAMIC_IMPORT_RE = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g

/** 外部包判断：非相对路径 */
function isExternal(spec) {
  return !spec.startsWith('.') && !spec.startsWith('/')
}

/** 从 Vue 文件中提取 <script> 内容 */
function extractScriptContent(content) {
  const match = content.match(/<script[^>]*>([\s\S]*?)<\/script>/i)
  return match ? match[1] : content
}

/** 从文件内容中提取 import/require 路径 */
function extractImports(content) {
  const specs = new Set()
  let m
  for (const re of [IMPORT_RE, REQUIRE_RE, DYNAMIC_IMPORT_RE]) {
    const copy = new RegExp(re.source, 'g')
    while ((m = copy.exec(content)) !== null) specs.add(m[1])
  }
  return [...specs]
}

/** 将 spec 解析为可能的文件路径（不含扩展名时尝试多种扩展名） */
function resolveSpec(spec, fromDir, repoRoot) {
  if (isExternal(spec)) return null

  const normalized = path.normalize(spec)
  const absPath = path.resolve(fromDir, normalized)
  const rel = path.relative(repoRoot, absPath)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null

  const ext = path.extname(absPath)
  if (SUPPORTED_EXT.includes(ext)) {
    return fs.existsSync(absPath) ? path.relative(repoRoot, absPath) : null
  }

  const candidates = [
    absPath + '.ts',
    absPath + '.tsx',
    absPath + '.js',
    absPath + '.jsx',
    absPath + '.vue',
    path.join(absPath, 'index.js'),
    path.join(absPath, 'index.ts'),
    path.join(absPath, 'index.tsx')
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return path.relative(repoRoot, candidate)
    }
  }
  return null
}

/** 递归收集仓库内 .js/.ts/.vue 文件（repo-relative 路径） */
function collectFiles(repoPath) {
  const files = []
  const scan = (dir) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.name.startsWith('.') || IGNORE_DIRS.includes(entry.name)) continue
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          scan(full)
        } else {
          const ext = path.extname(entry.name).toLowerCase()
          if (SUPPORTED_EXT.includes(ext)) {
            files.push(path.relative(repoPath, full))
          }
        }
      }
    } catch (error) {
      // Log error but continue scanning other directories
      console.error(`Error scanning directory: ${dir}`, error.message)
    }
  }
  scan(repoPath)
  return files
}

/** 构建依赖邻接表 Map<filePath, string[]> */
function buildAdjacencyMap(repoPath) {
  const map = new Map()
  const files = collectFiles(repoPath)
  const absRoot = path.resolve(repoPath)

  for (const relFile of files) {
    const fullPath = path.join(absRoot, relFile)
    const dir = path.dirname(fullPath)
    let content
    try {
      content = fs.readFileSync(fullPath, 'utf8')
    } catch {
      continue
    }

    const ext = path.extname(relFile).toLowerCase()
    if (ext === '.vue') {
      content = extractScriptContent(content)
    }

    const specs = extractImports(content)
    const deps = []
    for (const spec of specs) {
      const resolved = resolveSpec(spec, dir, absRoot)
      if (resolved && resolved !== relFile) {
        deps.push(resolved)
      }
    }
    map.set(relFile, [...new Set(deps)])
  }
  return map
}

/** 将节点按目录分组，用于折叠 */
function groupByDir(nodes) {
  const byDir = new Map()
  for (const n of nodes) {
    const dir = path.dirname(n) || '.'
    if (!byDir.has(dir)) byDir.set(dir, [])
    byDir.get(dir).push(n)
  }
  return byDir
}

/** 生成 Mermaid 图（节点过多时按目录折叠） */
function toMermaid(adjMap, maxNodes = 50) {
  const allNodes = new Set()
  adjMap.forEach((deps, src) => {
    allNodes.add(src)
    deps.forEach(d => allNodes.add(d))
  })
  const nodes = [...allNodes]

  const collapse = nodes.length > maxNodes
  const lines = ['```mermaid', 'flowchart LR']

  if (collapse) {
    const byDir = groupByDir(nodes)
    const dirIds = new Map()
    let id = 0
    byDir.forEach((files, dir) => {
      const subId = `dir_${id++}`
      dirIds.set(dir, subId)
      const label = dir === '.' ? 'root' : dir
      lines.push(`  subgraph ${subId}["${label}"]`)
      for (const f of files) {
        const nodeId = toNodeId(f)
        lines.push(`    ${nodeId}["${path.basename(f)}"]`)
      }
      lines.push('  end')
    })

    adjMap.forEach((deps, src) => {
      const srcId = toNodeId(src)
      for (const d of deps) {
        lines.push(`  ${srcId} --> ${toNodeId(d)}`)
      }
    })
  } else {
    nodes.forEach(f => {
      const nodeId = toNodeId(f)
      lines.push(`  ${nodeId}["${f}"]`)
    })
    adjMap.forEach((deps, src) => {
      for (const d of deps) {
        lines.push(`  ${toNodeId(src)} --> ${toNodeId(d)}`)
      }
    })
  }

  lines.push('```')
  return lines.join('\n')
}

function toNodeId(filePath) {
  const s = filePath.replace(/[^a-zA-Z0-9_/.-]/g, '_').replace(/\//g, '_').replace(/^_+/, '')
  return ('n_' + (s || 'node')).replace(/__+/g, '_')
}

/**
 * 分析仓库依赖并返回 Mermaid 图
 * @param {string} repoPath - 仓库根路径
 * @param {Object} options - 选项
 * @param {number} options.maxNodes - 最大节点数，超过则按目录折叠，默认 50
 * @returns {Object} { adjacencyMap, mermaid }
 */
function analyzeDependencies(repoPath, options = {}) {
  const absPath = path.resolve(repoPath)
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
    return { adjacencyMap: new Map(), mermaid: '```mermaid\nflowchart LR\n  error["Invalid repo path"]\n```' }
  }

  const adjacencyMap = buildAdjacencyMap(absPath)
  const maxNodes = options.maxNodes ?? 50
  const mermaid = toMermaid(adjacencyMap, maxNodes)

  return { adjacencyMap, mermaid }
}

module.exports = {
  analyzeDependencies,
  buildAdjacencyMap,
  toMermaid,
  extractImports,
  extractScriptContent,
  isExternal,
  resolveSpec,
  collectFiles
}
