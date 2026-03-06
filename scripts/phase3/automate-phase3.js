#!/usr/bin/env node

/**
 * 第3阶段自动化执行主脚本
 * 协调从代码分析到Lightrag集成的完整流程
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 配置
const CONFIG = {
  // 扫描根目录
  scanRoot: process.argv[2] || './test-repos',
  // 输出目录
  outputDir: './output',
  // Lightrag输入目录
  lightragInputDir: '/Users/wuhao/Desktop/my_dashboard/inputs',
  // 是否跳过已分析的仓库
  force: process.argv.includes('--force'),
  // 是否只分析增量变更
  incremental: process.argv.includes('--incremental')
};

async function main() {
  console.log('🚀 第3阶段自动化执行开始');
  console.log(`📁 扫描目录: ${CONFIG.scanRoot}`);
  console.log(`📊 输出目录: ${CONFIG.outputDir}`);
  console.log(`🔗 Lightrag目录: ${CONFIG.lightragInputDir}`);
  
  try {
    // 步骤1: 执行第一阶段 - 仓库扫描和分析
    await runPhase1();
    
    // 步骤2: 准备Lightrag输入
    await prepareLightragInput();
    
    // 步骤3: 触发Lightrag处理
    await triggerLightragProcessing();
    
    // 步骤4: 验证集成结果
    await verifyIntegration();
    
    console.log('\n✅ 第3阶段自动化执行完成！');
  } catch (error) {
    console.error('❌ 第3阶段执行失败:', error.message);
    process.exit(1);
  }
}

async function runPhase1() {
  console.log('\n🔍 步骤1: 执行第一阶段 - 仓库扫描和分析');
  
  const scanArgs = [CONFIG.scanRoot];
  if (CONFIG.force) scanArgs.push('--force');
  if (CONFIG.incremental) scanArgs.push('--incremental');
  if (CONFIG.analyze) scanArgs.push('--analyze');
  
  try {
    // 执行仓库扫描
    const cmd = `node scanner/index.js ${scanArgs.join(' ')}`;
    console.log(`   执行命令: ${cmd}`);
    execSync(cmd, { stdio: 'inherit' });
    console.log('   ✅ 第一阶段完成');
  } catch (error) {
    throw new Error(`第一阶段执行失败: ${error.message}`);
  }
}

async function prepareLightragInput() {
  console.log('\n📄 步骤2: 准备Lightrag输入文档');
  
  const repoDocsDir = path.join(CONFIG.outputDir, 'repo-docs');
  if (!fs.existsSync(repoDocsDir)) {
    console.log('   ⚠️ 无仓库分析结果，跳过Lightrag准备');
    return;
  }
  
  const repos = fs.readdirSync(repoDocsDir).filter(f => 
    fs.statSync(path.join(repoDocsDir, f)).isDirectory()
  );
  
  console.log(`   📁 发现 ${repos.length} 个仓库分析结果`);
  
  for (const repo of repos) {
    const repoDir = path.join(repoDocsDir, repo);
    const lightragFile = path.join(CONFIG.lightragInputDir, `${repo}.txt`);
    
    // 将Markdown文件转换为纯文本
    const content = await convertRepoToPlainText(repoDir, repo);
    fs.writeFileSync(lightragFile, content, 'utf8');
    console.log(`   ✅ 转换 ${repo} -> ${lightragFile}`);
  }
}

async function convertRepoToPlainText(repoDir, repoName) {
  let content = `# ${repoName}\n\n`;
  
  // 读取主要分析文件
  const files = [
    '00-overview.md',
    '01-files-analysis.md', 
    '02-business-index.md',
    '08-health-analysis.md'
  ];
  
  for (const file of files) {
    const filePath = path.join(repoDir, file);
    if (fs.existsSync(filePath)) {
      const fileContent = fs.readFileSync(filePath, 'utf8');
      content += `\n## ${file}\n\n${fileContent}\n`;
    }
  }
  
  return content;
}

async function triggerLightragProcessing() {
  console.log('\n🔄 步骤3: 触发Lightrag处理');
  
  try {
    // 触发Lightrag扫描
    const response = await fetch('http://localhost:9621/documents/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    
    if (response.ok) {
      console.log('   ✅ Lightrag扫描已启动');
      
      // 等待处理完成
      await waitForLightragProcessing();
    } else {
      throw new Error(`Lightrag API返回错误: ${response.status}`);
    }
  } catch (error) {
    console.log('   ⚠️ Lightrag处理触发失败，可能服务未运行');
    console.log('   提示: 请确保Lightrag服务在 http://localhost:9621 运行');
  }
}

async function waitForLightragProcessing() {
  const maxWaitTime = 60000; // 60秒
  const checkInterval = 2000; // 2秒
  
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitTime) {
    try {
      const response = await fetch('http://localhost:9621/documents/pipeline_status');
      const status = await response.json();
      
      if (!status.busy) {
        console.log('   ✅ Lightrag处理完成');
        return;
      }
    } catch (error) {
      // 忽略检查错误
    }
    
    await new Promise(resolve => setTimeout(resolve, checkInterval));
  }
  
  console.log('   ⚠️ Lightrag处理超时，继续执行');
}

async function verifyIntegration() {
  console.log('\n✅ 步骤4: 验证集成结果');
  
  try {
    const response = await fetch('http://localhost:9621/documents/status_counts');
    const status = await response.json();
    
    console.log(`   📊 Lightrag文档状态:`);
    console.log(`   - 已处理: ${status.status_counts.processed}`);
    console.log(`   - 处理中: ${status.status_counts.processing}`);
    console.log(`   - 失败: ${status.status_counts.failed}`);
    
    if (status.status_counts.processed > 0) {
      console.log('   ✅ 集成验证成功！');
    } else {
      console.log('   ⚠️ 未发现已处理文档，可能需要手动检查');
    }
  } catch (error) {
    console.log('   ⚠️ 验证失败，Lightrag服务可能不可用');
  }
}

// 启动主流程
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { main };