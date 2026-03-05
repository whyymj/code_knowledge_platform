const fs = require('fs')
const path = require('path')

class ReportGenerator {
  constructor(reportDir) {
    this.reportDir = reportDir
    
    if (!fs.existsSync(reportDir)) {
      fs.mkdirSync(reportDir, { recursive: true })
    }
  }
  
  generate(repos) {
    this.generateInventory(repos)
    this.generateTechStack(repos)
    this.generateDomain(repos)
    this.generateSummary(repos)
  }
  
  generateInventory(repos) {
    const createdAt = new Date().toISOString()
    let md = `# 仓库清单报告

> 创建时间: ${createdAt}
> 仓库总数: ${repos.length}

---

## 仓库列表

`
    
    for (const repo of repos) {
      md += `### ${repo.name}

- **远程地址**: \`${repo.remote_url || 'N/A'}\`
- **技术栈**: ${repo.framework || 'N/A'} / ${repo.language || 'N/A'}
- **构建工具**: ${repo.build_tool || 'N/A'}
- **版本**: ${repo.version || 'N/A'}
- **描述**: ${repo.description || '无'}
- **所属域**: ${repo.domain || '其他'}
- **类型**: ${repo.type || '应用'}

---

`
    }
    
    fs.writeFileSync(
      path.join(this.reportDir, 'inventory.md'),
      md,
      'utf8'
    )
  }
  
  generateTechStack(repos) {
    const stats = {}
    for (const repo of repos) {
      const fw = repo.framework || 'Unknown'
      stats[fw] = (stats[fw] || 0) + 1
    }
    
    const createdAt = new Date().toISOString()
    let md = `# 技术栈分布

> 创建时间: ${createdAt}

| 框架 | 数量 | 占比 |
|------|------|------|
`
    
    const total = repos.length
    for (const [fw, count] of Object.entries(stats).sort((a, b) => b[1] - a[1])) {
      const pct = ((count / total) * 100).toFixed(1)
      md += `| ${fw} | ${count} | ${pct}% |\n`
    }
    
    fs.writeFileSync(
      path.join(this.reportDir, 'tech-stack.md'),
      md,
      'utf8'
    )
  }
  
  generateDomain(repos) {
    const stats = {}
    for (const repo of repos) {
      const domain = repo.domain || '其他'
      stats[domain] = (stats[domain] || 0) + 1
    }
    
    const createdAt = new Date().toISOString()
    let md = `# 业务域分布

> 创建时间: ${createdAt}

| 域 | 数量 | 占比 |
|----|------|------|
`
    
    const total = repos.length
    for (const [domain, count] of Object.entries(stats).sort((a, b) => b[1] - a[1])) {
      const pct = ((count / total) * 100).toFixed(1)
      md += `| ${domain} | ${count} | ${pct}% |\n`
    }
    
    fs.writeFileSync(
      path.join(this.reportDir, 'domain.md'),
      md,
      'utf8'
    )
  }
  
  generateSummary(repos) {
    const summary = {
      total: repos.length,
      byDomain: {},
      byFramework: {},
      byType: {}
    }
    
    for (const repo of repos) {
      const domain = repo.domain || '其他'
      const fw = repo.framework || 'Unknown'
      const type = repo.type || '应用'
      
      summary.byDomain[domain] = (summary.byDomain[domain] || 0) + 1
      summary.byFramework[fw] = (summary.byFramework[fw] || 0) + 1
      summary.byType[type] = (summary.byType[type] || 0) + 1
    }
    
    summary.createdAt = new Date().toISOString()
    fs.writeFileSync(
      path.join(this.reportDir, 'summary.json'),
      JSON.stringify(summary, null, 2),
      'utf8'
    )
  }
}

module.exports = ReportGenerator
