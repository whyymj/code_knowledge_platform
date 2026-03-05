#!/usr/bin/env node
/**
 * code_analyzer detectAPIs / detectAPIsDetailed 测试
 */

const { describe, it } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const CodeAnalyzer = require('../analyzer/code_analyzer')

const FIXTURES = path.join(__dirname, 'fixtures', 'api-repo')

describe('code_analyzer', () => {
  const analyzer = new CodeAnalyzer()

  describe('detectAPIs', () => {
    it('返回字符串数组', () => {
      const apis = analyzer.detectAPIs(FIXTURES)
      assert.ok(Array.isArray(apis))
    })
  })

  describe('detectAPIsDetailed', () => {
    it('返回结构化路由列表', () => {
      const apis = analyzer.detectAPIsDetailed(FIXTURES)
      assert.ok(Array.isArray(apis))
      apis.forEach(a => {
        assert.ok('method' in a)
        assert.ok('path' in a)
        assert.ok('file' in a)
      })
    })
    it('识别 app.get/post 等', () => {
      const apis = analyzer.detectAPIsDetailed(FIXTURES)
      const getUsers = apis.find(a => a.path.includes('/api/users') && a.method === 'GET')
      const postUsers = apis.find(a => a.path.includes('/api/users') && a.method === 'POST')
      assert.ok(getUsers || postUsers, '应识别 routes.js 中的路由')
    })
  })
})
