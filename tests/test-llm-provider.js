#!/usr/bin/env node
/**
 * LLM Provider 测试脚本
 * 
 * 用法:
 *   node tests/test-llm-provider.js [provider]
 * 
 * 示例:
 *   node tests/test-llm-provider.js openai
 *   node tests/test-llm-provider.js anthropic
 *   node tests/test-llm-provider.js minimax
 *   node tests/test-llm-provider.js custom
 */

require('dotenv').config({ override: true })
const LLMClient = require('../llm/client')

async function testProvider(providerName) {
  console.log(`\n${'='.repeat(60)}`)
  console.log(`Testing Provider: ${providerName}`)
  console.log('='.repeat(60))
  
  try {
    const client = new LLMClient({ provider: providerName })
    
    console.log('\n📋 Configuration:')
    console.log(`  Provider: ${client.provider}`)
    console.log(`  Model: ${client.model}`)
    console.log(`  Base URL: ${client.baseUrl}`)
    console.log(`  API Key: ${client.apiKey ? '✅ Set' : '❌ Not Set'}`)
    
    if (!client.apiKey) {
      console.log('\n⚠️  Warning: API Key not set. Skipping API call.')
      console.log('Please set the appropriate environment variable:')
      console.log(`  ${providerName.toUpperCase()}_API_KEY=your-key-here`)
      return
    }
    
    console.log('\n🚀 Sending test request...')
    const startTime = Date.now()
    
    const response = await client.chatWithSystem(
      '你是一个代码分析专家。请用简洁的语言回答。',
      '请用一句话介绍 JavaScript 的主要特点。'
    )
    
    const duration = Date.now() - startTime
    
    console.log('\n✅ Response received!')
    console.log(`⏱️  Duration: ${duration}ms`)
    console.log('\n📝 Response:')
    console.log(response)
    
    console.log('\n✅ Test passed!')
    
  } catch (error) {
    console.log('\n❌ Test failed!')
    console.log(`Error: ${error.message}`)
    
    if (error.message.includes('Invalid API key')) {
      console.log('\n💡 Tip: Check your API key in .env file')
    } else if (error.message.includes('ECONNREFUSED')) {
      console.log('\n💡 Tip: Check if the service is running')
    }
  }
}

async function main() {
  const provider = process.argv[2] || process.env.LLM_PROVIDER || 'openai'
  
  console.log('\n🔍 LLM Provider Test')
  console.log('Environment variables loaded from .env file')
  
  const supportedProviders = LLMClient.getSupportedProviders()
  console.log(`\n📦 Supported providers: ${supportedProviders.join(', ')}`)
  
  if (!supportedProviders.includes(provider)) {
    console.log(`\n❌ Error: Unknown provider "${provider}"`)
    console.log(`Supported providers: ${supportedProviders.join(', ')}`)
    process.exit(1)
  }
  
  await testProvider(provider)
  
  console.log('\n' + '='.repeat(60))
  console.log('Test completed')
  console.log('='.repeat(60) + '\n')
}

main().catch(console.error)