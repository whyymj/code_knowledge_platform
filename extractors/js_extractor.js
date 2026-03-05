const fs = require('fs')
const path = require('path')

class JsExtractor {
  extract(dir) {
    const pkg = this.getPackage(dir)
    const readme = this.getReadme(dir)
    
    if (!pkg) return null
    
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    
    return {
      language: 'JavaScript/TypeScript',
      framework: this.detectFramework(deps),
      buildTool: this.detectBuildTool(deps),
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
      dependencies: Object.keys(pkg.dependencies || {}),
      devDependencies: Object.keys(pkg.devDependencies || {}),
      scripts: Object.keys(pkg.scripts || {}),
      readme: readme
    }
  }
  
  getPackage(dir) {
    const pkgPath = path.join(dir, 'package.json')
    try {
      return JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    } catch {
      return null
    }
  }
  
  getReadme(dir) {
    const names = ['README.md', 'readme.md', 'Readme.md', 'README.MD']
    for (const name of names) {
      const readmePath = path.join(dir, name)
      if (fs.existsSync(readmePath)) {
        const content = fs.readFileSync(readmePath, 'utf8')
        return content.slice(0, 3000)
      }
    }
    return null
  }
  
  detectFramework(deps) {
    if (deps['nuxt'] || deps['@nuxt/']) return 'Nuxt'
    if (deps['vue'] && deps['vite']) return 'Vue3'
    if (deps['vue']) return 'Vue2'
    if (deps['react']) return 'React'
    if (deps['@angular/core']) return 'Angular'
    if (deps['svelte']) return 'Svelte'
    return 'Unknown'
  }
  
  detectBuildTool(deps) {
    if (deps['vite']) return 'Vite'
    if (deps['webpack'] || deps['@webpack/']) return 'Webpack'
    if (deps['rollup'] || deps['@rollup/']) return 'Rollup'
    if (deps['esbuild']) return 'Esbuild'
    if (deps['@parcel/config']) return 'Parcel'
    return 'Unknown'
  }
}

module.exports = JsExtractor
