# no-report-repo - 依赖关系图

> 创建时间: 2026-03-05T10:30:24.837Z

```mermaid
flowchart LR
  n_api-repo_router.js["api-repo/router.js"]
  n_api-repo_routes.js["api-repo/routes.js"]
  n_dep-repo_a.js["dep-repo/a.js"]
  n_dep-repo_b.js["dep-repo/b.js"]
  n_dep-repo_utils.js["dep-repo/utils.js"]
  n_dep-repo_c.js["dep-repo/c.js"]
  n_dep-repo_a.js --> n_dep-repo_b.js
  n_dep-repo_a.js --> n_dep-repo_utils.js
  n_dep-repo_a.js --> n_dep-repo_c.js
  n_dep-repo_b.js --> n_dep-repo_c.js
```

---

*本报告由 AI 代码分析 Agent 自动生成*