const fs = require('fs')
const path = require('path')

class FileStorage {
  constructor(baseDir) {
    this.baseDir = baseDir
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true })
    }
  }

  async init() {
    return
  }

  async saveRepo(repo) {
    const repoDir = path.join(this.baseDir, repo.name)
    if (!fs.existsSync(repoDir)) {
      fs.mkdirSync(repoDir, { recursive: true })
    }

    const meta = {
      name: repo.name,
      path: repo.path,
      remote: repo.remote,
      domain: repo.domain,
      type: repo.type,
      language: repo.language,
      framework: repo.framework,
      buildTool: repo.buildTool,
      version: repo.version,
      description: repo.description,
      lastCommit: repo.lastCommit,
      scannedAt: new Date().toISOString()
    }

    fs.writeFileSync(
      path.join(repoDir, 'metadata.json'),
      JSON.stringify(meta, null, 2),
      'utf8'
    )

    if (repo.readme) {
      fs.writeFileSync(
        path.join(repoDir, 'README.md'),
        repo.readme,
        'utf8'
      )
    }

    return repo.name
  }

  async getAllRepos() {
    const repos = []
    const dirs = fs.readdirSync(this.baseDir, { withFileTypes: true })
    
    for (const dir of dirs) {
      if (dir.isDirectory()) {
        const metaPath = path.join(this.baseDir, dir.name, 'metadata.json')
        if (fs.existsSync(metaPath)) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
          repos.push(meta)
        }
      }
    }
    
    return repos.sort((a, b) => a.name.localeCompare(b.name))
  }

  async getReposByDomain(domain) {
    const all = await this.getAllRepos()
    return all.filter(r => r.domain === domain)
  }

  async getStats() {
    const repos = await this.getAllRepos()
    return { total: repos.length }
  }

  async exportJson(filePath) {
    const repos = await this.getAllRepos()
    fs.writeFileSync(filePath, JSON.stringify(repos, null, 2), 'utf8')
  }

  close() {
    return
  }
}

module.exports = FileStorage
