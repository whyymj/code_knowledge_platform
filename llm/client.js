#!/usr/bin/env node
/**
 * LLM 调用模块 - MiniMax 大模型
 */

try {
  require('dotenv').config({ override: true })
} catch (e) {
  // dotenv 可能未安装，忽略
}

const https = require('https')
const http = require('http')

const DEFAULT_MODEL = 'MiniMax-M2.5'
const DEFAULT_BASE_URL = 'https://api.minimax.chat'

class LLMClient {
  constructor(options = {}) {
    // 强制使用 MiniMax，忽略所有其他环境变量
    // 优先使用传入的参数或 MINIMAX_MODEL 环境变量
    this.apiKey = options.apiKey || process.env.MINIMAX_API_KEY || ''
    this.baseUrl = options.baseUrl || process.env.MINIMAX_BASE_URL || DEFAULT_BASE_URL
    this.model = options.model || process.env.MINIMAX_MODEL || DEFAULT_MODEL
    this.groupId = options.groupId || process.env.MINIMAX_GROUP_ID || ''
  }
  
  async chat(messages, options = {}) {
    const timeout = options.timeout || 300000  // 默认5分钟超时
    const payload = {
      model: this.model,
      messages: messages,
      temperature: options.temperature || 0.7,
      max_tokens: options.max_tokens || 4096,
      stream: false
    }

    return this.requestWithTimeout('/v1/text/chatcompletion_v2', payload, timeout)
  }
  
  async chatWithSystem(system, userMsg, options = {}) {
    return this.chat([
      { role: 'system', content: system },
      { role: 'user', content: userMsg }
    ], options)
  }
  
  request(endpoint, payload) {
    return new Promise((resolve, reject) => {
      const url = new URL(endpoint, this.baseUrl)

      const headers = {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }

      if (this.groupId) {
        headers['GroupId'] = this.groupId
      }

      const options = {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname,
        method: 'POST',
        headers: headers
      }

      const protocol = url.protocol === 'https:' ? https : http
      const req = protocol.request(options, (res) => {
        let data = ''

        res.on('data', chunk => data += chunk)
        res.on('end', () => {
          try {
            const json = JSON.parse(data)
            if (json.choices && json.choices[0]) {
              resolve(json.choices[0].message.content)
            } else if (json.base_resp && json.base_resp.status_code !== 0) {
              reject(new Error(`API Error: ${json.base_resp.status_msg}`))
            } else {
              resolve(json)
            }
          } catch (e) {
            reject(new Error(`Parse error: ${data}`))
          }
        })
      })

      req.on('error', reject)
      req.write(JSON.stringify(payload))
      req.end()
    })
  }

  requestWithTimeout(endpoint, payload, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`LLM 请求超时 (${timeout}ms)`))
      }, timeout)

      this.request(endpoint, payload)
        .then(result => {
          clearTimeout(timer)
          resolve(result)
        })
        .catch(error => {
          clearTimeout(timer)
          reject(error)
        })
    })
  }
  
  static getSupportedProviders() {
    return ['minimax']
  }
  
  static getProviderConfig(provider) {
    return {
      apiKey: process.env.MINIMAX_API_KEY || '',
      baseUrl: process.env.MINIMAX_BASE_URL || DEFAULT_BASE_URL,
      model: process.env.MINIMAX_MODEL || DEFAULT_MODEL,
      groupId: process.env.MINIMAX_GROUP_ID || ''
    }
  }
}

module.exports = LLMClient
