const fs = require('fs')
const path = require('path')

/**
 * 文件缓存类 - 减少重复文件读取
 */
class FileCache {
  constructor() {
    this.cache = new Map()
  }

  /**
   * 读取文件内容，优先从缓存获取
   * @param {string} filePath - 文件路径
   * @returns {string} 文件内容
   */
  read(filePath) {
    if (this.cache.has(filePath)) {
      return this.cache.get(filePath)
    }
    const content = fs.readFileSync(filePath, 'utf8')
    this.cache.set(filePath, content)
    return content
  }

  /**
   * 清除缓存
   */
  clear() {
    this.cache.clear()
  }

  /**
   * 检查文件是否在缓存中
   * @param {string} filePath - 文件路径
   * @returns {boolean} 是否在缓存中
   */
  has(filePath) {
    return this.cache.has(filePath)
  }

  /**
   * 获取缓存大小
   * @returns {number} 缓存的文件数量
   */
  size() {
    return this.cache.size
  }
}

module.exports = FileCache