#!/usr/bin/env node
/**
 * 增量分析测试
 */

const { describe, it } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const RepoAgent = require('../analyzer/repo_agent')

const FIXTURES = path.join(__dirname, 'fixtures')
const OUTPUT = path.join(__dirname, 'fixtures', 'incremental-output')

describe('incremental analysis', () => {
  const agent = new RepoAgent({
    outputDir: OUTPUT,
    secondPass: { enabled: false },
    batch: { skipRecentHours: 0 }
  })

  describe('_getChangedFiles', () => {
    it('无 .last-analyzed 时返回 null', () => {
      const reportDir = path.join(OUTPUT, 'nonexistent-repo')
      const result = agent._getChangedFiles(FIXTURES, reportDir)
      assert.strictEqual(result, null)
    })
    it('有 .last-analyzed 时返回数组', () => {
      const reportDir = path.join(OUTPUT, 'test-repo-changed')
      fs.mkdirSync(reportDir, { recursive: true })
      fs.writeFileSync(path.join(reportDir, '.last-analyzed'), '2000-01-01T00:00:00.000Z')
      const result = agent._getChangedFiles(FIXTURES, reportDir)
      assert.ok(Array.isArray(result))
      try { fs.rmSync(reportDir, { recursive: true, force: true }) } catch (_) {}
    })
  })

  describe('_buildSecondPassStatus', () => {
    it('根据 failed 构建各维度状态', () => {
      const status = agent._buildSecondPassStatus({ failed: ['risk'] })
      assert.strictEqual(status?.flow, 'ok')
      assert.strictEqual(status?.risk, 'fail')
    })
  })
})
