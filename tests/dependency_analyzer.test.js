#!/usr/bin/env node
/**
 * dependency_analyzer 测试
 */

const { describe, it } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const {
  extractImports,
  extractScriptContent,
  isExternal,
  resolveSpec,
  collectFiles,
  buildAdjacencyMap,
  toMermaid,
  analyzeDependencies
} = require('../analyzer/dependency_analyzer')

const FIXTURES = path.join(__dirname, 'fixtures', 'dep-repo')

describe('dependency_analyzer', () => {
  describe('extractImports', () => {
    it('提取 import from 路径', () => {
      const code = `import { foo } from './a'\nimport bar from "./b"`
      const specs = extractImports(code)
      assert.deepStrictEqual(specs.sort(), ['./a', './b'])
    })
    it('提取 require 路径', () => {
      const code = `const x = require('./utils')`
      const specs = extractImports(code)
      assert.ok(specs.includes('./utils'))
    })
    it('提取动态 import', () => {
      const code = `import('./lazy')`
      const specs = extractImports(code)
      assert.ok(specs.includes('./lazy'))
    })
    it('过滤重复', () => {
      const code = `import './a'\nimport './a'`
      const specs = extractImports(code)
      assert.strictEqual(specs.length, 1)
    })
  })

  describe('extractScriptContent', () => {
    it('从 Vue 文件提取 script 内容', () => {
      const vue = `<template><div/></template>\n<script>\nimport x from './a'\n</script>`
      const script = extractScriptContent(vue)
      assert.ok(script.includes("import x from './a'"))
    })
    it('无 script 时返回原内容', () => {
      const content = 'plain js'
      assert.strictEqual(extractScriptContent(content), content)
    })
  })

  describe('isExternal', () => {
    it('相对路径非外部', () => {
      assert.strictEqual(isExternal('./a'), false)
      assert.strictEqual(isExternal('../b'), false)
    })
    it('npm 包为外部', () => {
      assert.strictEqual(isExternal('vue'), true)
      assert.strictEqual(isExternal('lodash'), true)
    })
  })

  describe('collectFiles', () => {
    it('收集 .js 文件', () => {
      const files = collectFiles(FIXTURES)
      assert.ok(files.length >= 4)
      assert.ok(files.some(f => f.endsWith('a.js')))
    })
  })

  describe('buildAdjacencyMap', () => {
    it('构建邻接表', () => {
      const map = buildAdjacencyMap(FIXTURES)
      assert.ok(map.size > 0)
      const aDeps = map.get('a.js') || map.get(path.join('a.js'))
      assert.ok(Array.isArray(aDeps))
    })
  })

  describe('toMermaid', () => {
    it('生成 Mermaid 图', () => {
      const adj = new Map([
        ['a.js', ['b.js']],
        ['b.js', []]
      ])
      const mermaid = toMermaid(adj, 100)
      assert.ok(mermaid.includes('```mermaid'))
      assert.ok(mermaid.includes('flowchart LR'))
      assert.ok(mermaid.includes('-->'))
    })
  })

  describe('analyzeDependencies', () => {
    it('有效路径返回 adjacencyMap 和 mermaid', () => {
      const result = analyzeDependencies(FIXTURES)
      assert.ok(result.adjacencyMap instanceof Map)
      assert.ok(typeof result.mermaid === 'string')
      assert.ok(result.mermaid.includes('flowchart'))
    })
    it('无效路径返回 error 节点', () => {
      const result = analyzeDependencies('/nonexistent/path/xyz')
      assert.ok(result.mermaid.includes('Invalid repo path'))
    })
  })
})
