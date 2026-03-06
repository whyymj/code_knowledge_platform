// 性能基准测试
const fs = require('fs')
const path = require('path')
const { PerformanceObserver, performance } = require('perf_hooks')

// 测试文件缓存性能
async function testFileCachePerformance() {
  console.log('Testing FileCache performance...')
  
  const FileCache = require('../analyzer/file_cache')
  const cache = new FileCache()
  
  // 创建测试文件
  const testFile = './test-file.js'
  const testContent = 'console.log("test");\n'.repeat(1000)
  fs.writeFileSync(testFile, testContent)
  
  // 测试无缓存读取
  const startNoCache = performance.now()
  for (let i = 0; i < 100; i++) {
    fs.readFileSync(testFile, 'utf8')
  }
  const endNoCache = performance.now()
  
  // 测试有缓存读取
  const startWithCache = performance.now()
  for (let i = 0; i < 100; i++) {
    cache.read(testFile)
  }
  const endWithCache = performance.now()
  
  const noCacheTime = endNoCache - startNoCache
  const withCacheTime = endWithCache - startWithCache
  
  console.log(`Without cache: ${noCacheTime.toFixed(2)}ms`)
  console.log(`With cache: ${withCacheTime.toFixed(2)}ms`)
  console.log(`Improvement: ${(noCacheTime / withCacheTime).toFixed(2)}x faster`)
  
  // 清理测试文件
  fs.unlinkSync(testFile)
  
  return {
    noCacheTime,
    withCacheTime,
    improvement: noCacheTime / withCacheTime
  }
}

// 测试代码预处理器性能
async function testCodePreprocessorPerformance() {
  console.log('Testing CodePreprocessor performance...')
  
  const CodePreprocessor = require('../analyzer/code_preprocessor')
  const preprocessor = new CodePreprocessor({ maxTokens: 1000 })
  
  const largeCode = 'function testFunction() {\n' + 
    '  // This is a large function\n'.repeat(1000) +
    '}\n'.repeat(100)
  
  const start = performance.now()
  const compressed = preprocessor.compress(largeCode)
  const end = performance.now()
  
  const originalSize = largeCode.length
  const compressedSize = compressed.length
  const reduction = ((originalSize - compressedSize) / originalSize) * 100
  
  console.log(`Original size: ${originalSize} chars`)
  console.log(`Compressed size: ${compressedSize} chars`)
  console.log(`Reduction: ${reduction.toFixed(2)}%`)
  console.log(`Processing time: ${(end - start).toFixed(2)}ms`)
  
  return {
    originalSize,
    compressedSize,
    reduction,
    processingTime: end - start
  }
}

// 主测试函数
async function runPerformanceTests() {
  console.log('=== Performance Benchmark Tests ===\n')
  
  try {
    const cacheResults = await testFileCachePerformance()
    console.log('')
    
    const preprocessorResults = await testCodePreprocessorPerformance()
    console.log('')
    
    console.log('=== Summary ===')
    console.log(`File Cache: ${cacheResults.improvement.toFixed(2)}x faster`)
    console.log(`Code Preprocessing: ${preprocessorResults.reduction.toFixed(2)}% smaller`)
    
    // 验证改进目标
    const cacheTargetMet = cacheResults.improvement >= 2.0
    const preprocessingTargetMet = preprocessorResults.reduction >= 40.0
    
    console.log('\n=== Targets ===')
    console.log(`File Cache (2x faster): ${cacheTargetMet ? '✅ Met' : '❌ Not met'}`)
    console.log(`Code Preprocessing (40% smaller): ${preprocessingTargetMet ? '✅ Met' : '❌ Not met'}`)
    
    if (cacheTargetMet && preprocessingTargetMet) {
      console.log('\n🎉 All performance targets achieved!')
    }
    
  } catch (error) {
    console.error('Performance test failed:', error)
    process.exit(1)
  }
}

runPerformanceTests().catch(console.error)