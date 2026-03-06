// Test PromisePool with timeout
const fs = require('fs')
const path = require('path')

// Mock the PromisePool class
class PromisePool {
  constructor(maxConcurrent, timeout = 1000) {
    this.maxConcurrent = maxConcurrent
    this.timeout = timeout
    this.running = 0
    this.queue = []
    this.results = []
  }

  add(fn) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Task timeout after ${this.timeout}ms`))
      }, this.timeout)

      this.queue.push({ 
        fn: async () => {
          clearTimeout(timeoutId)
          return await fn()
        }, 
        resolve, 
        reject 
      })
      this.run()
    })
  }

  run() {
    while (this.running < this.maxConcurrent && this.queue.length > 0) {
      this.running++
      const { fn, resolve, reject } = this.queue.shift()
      fn()
        .then(result => {
          this.results.push(result)
          resolve(result)
        })
        .catch(error => reject(error))
        .finally(() => {
          this.running--
          this.run()
        })
    }
  }

  waitForAll() {
    return new Promise(resolve => {
      const check = () => {
        if (this.running === 0 && this.queue.length === 0) {
          resolve(this.results)
        } else {
          setTimeout(check, 50)
        }
      }
      check()
    })
  }
}

async function testTimeout() {
  console.log('Testing PromisePool timeout...')
  
  const pool = new PromisePool(2, 100) // 100ms timeout
  
  // Add a task that takes longer than timeout
  const promise = pool.add(async () => {
    await new Promise(resolve => setTimeout(resolve, 200))
    return 'should not reach here'
  })
  
  try {
    await promise
    console.error('✗ Timeout test failed - should have thrown error')
  } catch (error) {
    if (error.message.includes('timeout')) {
      console.log('✓ PromisePool timeout works correctly')
    } else {
      console.error('✗ Unexpected error:', error.message)
    }
  }
}

async function testNormalOperation() {
  console.log('Testing normal operation...')
  
  const pool = new PromisePool(2, 1000) // 1s timeout
  
  const promises = []
  for (let i = 0; i < 5; i++) {
    promises.push(pool.add(async () => {
      await new Promise(resolve => setTimeout(resolve, 10))
      return `result ${i}`
    }))
  }
  
  try {
    const results = await Promise.all(promises)
    if (results.length === 5) {
      console.log('✓ Normal operation works correctly')
    } else {
      console.error('✗ Unexpected number of results')
    }
  } catch (error) {
    console.error('✗ Normal operation failed:', error.message)
  }
}

async function runTests() {
  await testTimeout()
  await testNormalOperation()
  console.log('\nAll PromisePool tests completed!')
}

runTests().catch(console.error)