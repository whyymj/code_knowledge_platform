const sqlite3 = require('sqlite3').verbose()
const fs = require('fs')
const path = require('path')

class SqliteStorage {
  constructor(dbPath) {
    this.dbPath = dbPath
    this.db = null
    
    const dir = path.dirname(dbPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
  }
  
  async init() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) reject(err)
        else resolve()
      })
    }).then(() => this.createTables())
  }
  
  async createTables() {
    return new Promise((resolve, reject) => {
      const sql = `
        CREATE TABLE IF NOT EXISTS repos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT UNIQUE NOT NULL,
          path TEXT NOT NULL,
          remote_url TEXT,
          domain TEXT,
          type TEXT,
          language TEXT,
          framework TEXT,
          build_tool TEXT,
          version TEXT,
          description TEXT,
          readme TEXT,
          total_files INTEGER DEFAULT 0,
          last_commit_at TEXT,
          scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        
        CREATE TABLE IF NOT EXISTS dependencies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          repo_id INTEGER REFERENCES repos(id),
          dep_name TEXT NOT NULL,
          dep_version TEXT,
          dep_type TEXT,
          is_dev INTEGER DEFAULT 0
        );
        
        CREATE INDEX IF NOT EXISTS idx_repos_domain ON repos(domain);
        CREATE INDEX IF NOT EXISTS idx_repos_framework ON repos(framework);
        CREATE INDEX IF NOT EXISTS idx_deps_repo ON dependencies(repo_id);
      `
      
      this.db.exec(sql, (err) => {
        if (err) reject(err)
        else resolve()
      })
    })
  }
  
  async saveRepo(repo) {
    return new Promise((resolve, reject) => {
      const stmt = this.db.prepare(`
        INSERT OR REPLACE INTO repos 
        (name, path, remote_url, domain, type, language, framework, build_tool, 
         version, description, readme, last_commit_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      
      stmt.run(
        repo.name, repo.path, repo.remote, repo.domain, repo.type,
        repo.language, repo.framework, repo.buildTool, repo.version,
        repo.description, repo.readme, repo.lastCommit
      , function(err) {
        if (err) reject(err)
        else resolve(this.lastID)
      })
      
      stmt.finalize()
    })
  }
  
  async getAllRepos() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT * FROM repos ORDER BY name', [], (err, rows) => {
        if (err) reject(err)
        else resolve(rows)
      })
    })
  }
  
  async getReposByDomain(domain) {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM repos WHERE domain = ? ORDER BY name',
        [domain],
        (err, rows) => {
          if (err) reject(err)
          else resolve(rows)
        }
      )
    })
  }
  
  async getStats() {
    return new Promise((resolve, reject) => {
      this.db.get('SELECT COUNT(*) as total FROM repos', [], (err, row) => {
        if (err) reject(err)
        else resolve(row)
      })
    })
  }
  
  async exportJson(filePath) {
    const repos = await this.getAllRepos()
    fs.writeFileSync(filePath, JSON.stringify(repos, null, 2), 'utf8')
  }
  
  close() {
    if (this.db) this.db.close()
  }
}

module.exports = SqliteStorage
