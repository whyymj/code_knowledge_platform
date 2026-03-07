#!/bin/bash
# 检查批量分析进度的脚本

echo "=== smzdm 项目分析进度检查 ==="
echo "当前时间: $(date)"
echo

# 检查进程是否仍在运行
PROCESS=$(ps aux | grep "node scanner/index.js" | grep -v grep)
if [ -n "$PROCESS" ]; then
    echo "📊 分析进程: 运行中"
    echo "PID: $(echo $PROCESS | awk '{print $2}')"
else
    echo "📊 分析进程: 已完成或已停止"
fi
echo

# 统计已完成的分析项目数量
ANALYZED_COUNT=$(ls -la /Users/wuhao/Desktop/smzdm/code-knowledge-platform/output/repo-docs/ 2>/dev/null | grep '^d' | wc -l)
TOTAL_PROJECTS=147
echo "📈 完成情况:"
echo "已完成: $ANALYZED_COUNT / $TOTAL_PROJECTS 项目"
echo

# 当前分析的项目
if [ $ANALYZED_COUNT -gt 0 ]; then
    echo "📋 最近分析的项目:"
    ls -t /Users/wuhao/Desktop/smzdm/code-knowledge-platform/output/repo-docs/ | head -10
    echo
fi

# 查找最近的日志文件并显示最后几行
LOG_FILE=$(ls -tr /Users/wuhao/Desktop/smzdm/code-knowledge-platform/analysis_*.log 2>/dev/null | tail -1)
if [ -n "$LOG_FILE" ]; then
    echo "📝 最新日志 ($LOG_FILE) 最后5行:"
    tail -5 "$LOG_FILE"
fi