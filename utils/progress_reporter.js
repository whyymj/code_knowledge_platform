#!/usr/bin/env node
/**
 * 进度显示模块
 * 提供实时进度条、阶段性进度展示
 */

const chalk = require('chalk')
const ora = require('ora')

class ProgressReporter {
  constructor(options = {}) {
    this.verbose = options.verbose !== false
    this.showSpinner = options.showSpinner !== false
    this.currentStep = null
    this.totalFiles = 0
    this.analyzedFiles = 0
    this.spinner = null
    this.startTime = null
    this.lastUpdate = 0
    this.updateInterval = 1000  // 至少1秒更新一次
  }

  /**
   * 开始仓库分析
   */
  startRepo(repoName, totalFiles) {
    this.totalFiles = totalFiles
    this.analyzedFiles = 0
    this.startTime = Date.now()
    console.log(chalk.cyan(`\n🤖 开始分析仓库: ${repoName}`))
    console.log(chalk.gray(`📁 共 ${totalFiles} 个代码文件\n`))
    
    if (this.showSpinner) {
      this.spinner = ora('准备分析...').start()
    }
  }

  /**
   * 更新文件分析进度
   */
  updateFileProgress(current, total) {
    const now = Date.now()
    if (now - this.lastUpdate < this.updateInterval && current < total) {
      return
    }
    this.lastUpdate = now
    this.analyzedFiles = current

    const percent = Math.floor((current / total) * 100)
    const elapsed = Date.now() - this.startTime
    const avgTime = elapsed / current
    const remaining = (total - current) * avgTime
    const eta = this.formatTime(remaining)

    const progressBar = this.createProgressBar(percent, 30)
    const status = chalk.cyan(`分析进度: ${progressBar} ${percent}%`)
    const info = chalk.gray(`${current}/${total} 文件 | 预计剩余: ${eta}`)

    if (this.spinner) {
      this.spinner.text = `${status} ${info}`
    } else {
      process.stdout.write(`\r${status} ${info}`)
    }

    if (current === total) {
      this.finishFileProgress()
    }
  }

  /**
   * 完成文件分析
   */
  finishFileProgress() {
    if (this.spinner) {
      this.spinner.succeed(chalk.green('✅ 文件分析完成'))
      this.spinner = null
    } else {
      console.log('')
    }
    const duration = this.formatTime(Date.now() - this.startTime)
    console.log(chalk.gray(`⏱️ 耗时: ${duration}`))
  }

  /**
   * 开始分析大文件
   */
  startLargeFile(filePath, segments) {
    if (this.verbose) {
      console.log(chalk.yellow(`\n📄 大文件分段: ${filePath} (${segments} 段)`))
    }
    this.largeFileSegments = segments
    this.currentSegment = 0
  }

  /**
   * 更新大文件分段进度
   */
  updateSegmentProgress(segmentIndex, totalSegments) {
    if (!this.verbose) return

    const percent = Math.floor((segmentIndex / totalSegments) * 100)
    const progressBar = this.createProgressBar(percent, 20)
    process.stdout.write(`\r  ${chalk.cyan('分段分析:')} ${progressBar} ${percent}% (${segmentIndex}/${totalSegments})`)

    if (segmentIndex === totalSegments) {
      console.log('')
    }
  }

  /**
   * LLM 调用开始
   */
  startLLMCall(operation) {
    if (this.spinner) {
      this.spinner.text = chalk.yellow(`🔄 ${operation}...`)
      this.spinner.color = 'yellow'
    } else if (this.verbose) {
      console.log(chalk.yellow(`🔄 ${operation}...`))
    }
  }

  /**
   * LLM 调用完成
   */
  finishLLMCall(operation, duration) {
    if (this.verbose) {
      const timeStr = this.formatTime(duration)
      console.log(chalk.gray(`   ✓ ${operation} (${timeStr})`))
    }
  }

  /**
   * 显示阶段性任务
   */
  step(task) {
    if (this.verbose) {
      console.log(chalk.blue(`  ${task}`))
    }
  }

  /**
   * 显示警告
   */
  warn(message) {
    console.log(chalk.yellow(`  ⚠️ ${message}`))
  }

  /**
   * 显示错误
   */
  error(message) {
    console.log(chalk.red(`  ❌ ${message}`))
  }

  /**
   * 显示成功
   */
  success(message) {
    console.log(chalk.green(`  ✅ ${message}`))
  }

  /**
   * 创建进度条
   */
  createProgressBar(percent, width) {
    const filled = Math.floor((percent / 100) * width)
    const empty = width - filled
    const filledStr = '█'.repeat(filled)
    const emptyStr = '░'.repeat(empty)
    return chalk.cyan(`[${filledStr}${emptyStr}]`)
  }

  /**
   * 格式化时间
   */
  formatTime(ms) {
    const seconds = Math.floor(ms / 1000)
    if (seconds < 60) {
      return `${seconds}秒`
    }
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60
    if (minutes < 60) {
      return `${minutes}分${secs}秒`
    }
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return `${hours}小时${mins}分`
  }

  /**
   * 清除当前行（用于进度条更新）
   */
  clearLine() {
    process.stdout.write('\r\x1b[K')
  }

  /**
   * 获取统计信息
   */
  getStats() {
    const duration = Date.now() - this.startTime
    return {
      totalFiles: this.totalFiles,
      analyzedFiles: this.analyzedFiles,
      duration,
      avgTimePerFile: this.analyzedFiles > 0 ? duration / this.analyzedFiles : 0
    }
  }
}

module.exports = ProgressReporter