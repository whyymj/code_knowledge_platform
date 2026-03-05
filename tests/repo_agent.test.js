#!/usr/bin/env node
/**
 * RepoAgent generateApiDocSection 等测试
 */

const { describe, it } = require('node:test')
const assert = require('node:assert')
const RepoAgent = require('../analyzer/repo_agent')

describe('repo_agent', () => {
  const agent = new RepoAgent({ secondPass: { enabled: false } })

  describe('generateApiDocSection', () => {
    it('无 apiDetails 时返回空字符串', () => {
      const md = agent.generateApiDocSection({ apiDetails: [] }, 'test-repo')
      assert.strictEqual(md, '')
    })
    it('有 apiDetails 时生成表格', () => {
      const report = {
        apiDetails: [
          { method: 'GET', path: '/api/users', file: 'routes.js' },
          { method: 'POST', path: '/api/users', file: 'routes.js' }
        ],
        analyzedAt: '2026-01-01T00:00:00.000Z'
      }
      const md = agent.generateApiDocSection(report, 'test-repo')
      assert.ok(md.includes('# test-repo - API 文档'))
      assert.ok(md.includes('| 方法 | 路径 | 定义位置 |'))
      assert.ok(md.includes('/api/users'))
    })
  })
})
