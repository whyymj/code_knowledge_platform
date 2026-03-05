#!/usr/bin/env node
/**
 * readme_summarizer 测试
 */

const { describe, it } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { summarize, generateSummaryBlock } = require('../analyzer/readme_summarizer')

const FIXTURES = path.join(__dirname, 'fixtures', 'summary-repo')

describe('readme_summarizer', () => {
  describe('summarize', () => {
    it('提取 flows、risks、optimizations', () => {
      const s = summarize(FIXTURES)
      assert.ok(Array.isArray(s.flows))
      assert.ok(Array.isArray(s.risks))
      assert.ok(Array.isArray(s.optimizations))
      assert.ok(s.flows.length >= 1)
    })
  })

  describe('generateSummaryBlock', () => {
    it('空摘要返回空字符串', () => {
      const block = generateSummaryBlock({ flows: [], risks: [], optimizations: [] })
      assert.strictEqual(block, '')
    })
    it('有内容时生成区块', () => {
      const block = generateSummaryBlock({
        flows: [{ title: '流程1', desc: '描述' }],
        risks: [],
        optimizations: []
      })
      assert.ok(block.includes('## 快速概览'))
      assert.ok(block.includes('流程1'))
      assert.ok(block.includes('### 核心流程'))
    })
  })
})
