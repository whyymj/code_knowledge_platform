# AIGC Lowcode Monorepo

这是一个基于 pnpm workspace + turbo 的 monorepo 项目，包含 AIGC Lowcode 平台和相关的 API 服务。

## 项目结构

```
aigc_monorepo/
├── apps/                          # 应用程序目录
│   ├── bgm_aigc_lowcode/         # AIGC Lowcode 前端应用
│   └── api/                       # Node.js API 服务
├── packages/                      # 共享包目录
│   ├── eslint-config-custom/     # 共享 ESLint 配置
│   ├── prettier-config/          # 共享 Prettier 配置
│   ├── tsconfig/                 # 共享 TypeScript 配置
│   └── ui/                       # 共享 UI 组件库
└── ...配置文件
```

## 开发准备

### 环境要求

```bash
node -v
v22.4.0

pnpm -v
8.15.6
```

### 安装依赖

```bash
pnpm install
```

### 运行项目

```bash
# 启动所有项目
pnpm dev

# 启动单个项目
pnpm dev:lowcode  # 启动 AIGC Lowcode 前端
pnpm dev:api      # 启动 API 服务
```

### 构建项目

```bash
# 构建所有项目
pnpm build

# 构建单个项目
pnpm build --filter bgm_aigc_lowcode
pnpm build --filter api
```

### 其他命令

```bash
# 代码格式化
pnpm format

# 代码检查
pnpm lint

# 代码检查并修复
pnpm lint:fix

# 类型检查
pnpm type-check

# 给子项目安装workspace依赖
pnpm install <package-name> --workspace --filter <app-name>
```

## 技术栈

- **包管理**: pnpm workspace
- **构建工具**: turbo
- **前端框架**: Vue 3
- **语言**: TypeScript
- **代码规范**: ESLint + Prettier + Stylelint
