const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

class Finder {
  constructor(config) {
    this.config = config
    this.teamDomains = config.teamDomains
    this.excludeDirs = config.excludeDirs
  }
  
  findRepos(rootPath) {
    console.log('开始扫描仓库...')
    
    const entries = fs.readdirSync(rootPath, { withFileTypes: true })
    const repos = []
    
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (this.shouldExclude(entry.name)) continue
      
      const fullPath = path.join(rootPath, entry.name)
      const gitPath = path.join(fullPath, '.git')
      
      if (fs.existsSync(gitPath)) {
        const remote = this.getRemote(fullPath)
        if (this.isTeamRepo(remote)) {
          repos.push({
            name: entry.name,
            path: fullPath,
            remote: remote
          })
        }
      }
    }
    
    return repos
  }
  
  shouldExclude(name) {
    return name.startsWith('.') || 
           this.excludeDirs.includes(name)
  }
  
  getRemote(dir) {
    try {
      const result = execSync(
        `git -C "${dir}" remote get-url origin 2>/dev/null`,
        { encoding: 'utf8', timeout: 5000 }
      )
      return result.trim()
    } catch {
      return null
    }
  }
  
  isTeamRepo(url) {
    if (!url) return false
    return this.teamDomains.some(domain => url.includes(domain))
  }
}

module.exports = Finder
