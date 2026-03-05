class Classifier {
  classifyDomain(repoName) {
    const name = repoName.toLowerCase()
    
    // 业务域分类
    if (repoName.startsWith('bgm_')) return 'BGM后台'
    if (repoName.startsWith('h5_')) return 'H5移动端'
    if (repoName.startsWith('pc_') || repoName.startsWith('mobile_')) return 'PC移动端'
    if (repoName.startsWith('comp_')) return '组件库'
    if (repoName.startsWith('wx_')) return '小程序'
    if (repoName.includes('editor') || repoName.includes('z-editor')) return '编辑器'
    if (repoName.includes('hybrid') || repoName.startsWith('app_')) return 'Hybrid'
    if (repoName.includes('lowcode') || repoName.includes('aigc')) return '低代码/AIGC'
    if (repoName.startsWith('zdm') || repoName.includes('fe_platform')) return '工具/基建'
    if (repoName.includes('server') || repoName.includes('api_node')) return 'Node服务'
    if (repoName.startsWith('static_')) return '静态资源'
    if (repoName.startsWith('damo-') || repoName.startsWith('z-damo')) return '低代码平台'
    if (repoName.startsWith('fe_') || repoName.startsWith('fe-')) return '前端基建'
    
    return '其他'
  }
  
  classifyType(repoName, language) {
    if (repoName.startsWith('comp_')) return '组件库'
    if (repoName.startsWith('bgm_')) return '后台'
    if (repoName.startsWith('h5_') || repoName.startsWith('mobile_')) return 'H5'
    if (repoName.startsWith('pc_')) return 'PC'
    if (repoName.startsWith('wx_')) return '小程序'
    if (repoName.includes('server') || repoName.includes('api_')) return '服务端'
    if (repoName.includes('fe_') || repoName.includes('fe-')) return '前端基建'
    
    return '应用'
  }
  
  classifyTechStack(pkg) {
    if (!pkg) return { language: 'Unknown', framework: 'Unknown' }
    
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    
    // 检测框架
    let framework = 'Unknown'
    if (deps['nuxt'] || deps['@nuxt/']) framework = 'Nuxt'
    else if (deps['vue'] && deps['vite']) framework = 'Vue3'
    else if (deps['vue']) framework = 'Vue2'
    else if (deps['react']) framework = 'React'
    else if (deps['@angular/core']) framework = 'Angular'
    
    // 检测构建工具
    let buildTool = 'Unknown'
    if (deps['vite']) buildTool = 'Vite'
    else if (deps['webpack'] || deps['@webpack/']) buildTool = 'Webpack'
    else if (deps['rollup'] || deps['@rollup/']) buildTool = 'Rollup'
    
    return { framework, buildTool }
  }
}

module.exports = Classifier
