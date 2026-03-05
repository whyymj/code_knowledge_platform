#!/usr/bin/env node
/**
 * LLM 调用模块 - 使用 Minimax 进行代码分析
 * 
 * 支持功能:
 * - 代码逻辑分析
 * - 模块功能说明
 * - 代码解读
 */

const fs = require('fs')
const path = require('path')
const https = require('https')
const http = require('http')

const DEFAULT_MODEL = 'MiniMax-M2.5'
const DEFAULT_PROVIDER = 'minimax'

const PROVIDERS = {
  minimax: {
    apiKey: 'sk-cp-rFXUIztO-7RynGa2zjRQQJXGUkBp2X0rWi79rYGx4iQsJNcDOSpxl7p8tpPamyil3vvTjLidDD8wVnDCyeHmZqx9doGfd5jI2HpPqSAXfTmyDkpT7oTJpX4',
    baseUrl: 'https://api.minimax.chat/v1',
    model: 'MiniMax-M2.5',
    groupId: 'gp-cp-rFXUIztO-7RynGa2zjRQQJXGUkBp2X',
  }
}

class LLMClient {
  constructor(options = {}) {
    this.provider = options.provider || DEFAULT_PROVIDER
    this.config = PROVIDERS[this.provider]
    this.model = options.model || this.config.model
    this.apiKey = options.apiKey || this.config.apiKey
    this.groupId = options.groupId || this.config.groupId
    this.baseUrl = options.baseUrl || this.config.baseUrl
  }
  
  async chat(messages, options = {}) {
    const payload = {
      model: this.model,
      messages: messages,
      temperature: options.temperature || 0.7,
      max_tokens: options.max_tokens || 4096,
      stream: false
    }
    
    return this.request('/text/chatcompletion_v2', payload)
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
      
      // 确保路径正确
      const fullPath = url.pathname.includes('/v1/') ? url.pathname : `/v1${url.pathname}`
      
      const options = {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: fullPath,
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      }
      
      if (this.groupId && this.provider === 'minimax') {
        options.headers['Minimax-Group-ID'] = this.groupId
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
}

module.exports = LLMClient
