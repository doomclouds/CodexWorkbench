# CodexWorkbench

基于 Codex 桌面端的个人工作台插件集合，面向 Windows 和 macOS。通过可组合的本地工具、界面与工作流，逐步形成自己的工作环境。

[Luming Studio II](plugins/luming-studio-ii/README.md) 支持在 Codex 对话面板和 Web 工作台中编辑白板、独立 HTML 页面、文档和表格工作簿。

[Luming Skills](plugins/luming-skills/README.md) 把一套 AI 工程方法论落实为 25 项技能。先读[工程愿景](plugins/luming-skills/VISION.md)，了解我们希望 AI 如何独立判断、挑战现有设计并验证成果。遇到有取舍的需求，可以比较几种做法，再用 ImageGen 对照现有界面画出原型。用[界面与交互审查](plugins/luming-skills/skills/luming-ui-review/SKILL.md)分别检查产品设计、交互设计、视觉设计和真实使用体验。准备跨模块开发时，可以先设计接口、状态归属和验收方法，核对代码名称能否准确表达行为。提交前可手动审查同一份改动的架构和代码。交付时可用实测截图、录屏或输出生成离线验收报告。其他工程技能可用来审查变更影响、优化运行性能、核验性能数据、核实现有 Lint 规则、为新约定设计护栏，以及排查反复出现的错误。

## 安装插件

在 Codex 中添加远程商城 `https://github.com/doomclouds/CodexWorkbench`，然后选择要安装的插件。以下 CLI 命令以 Luming Skills 为例。

```sh
codex plugin marketplace add doomclouds/CodexWorkbench --ref main
codex plugin add luming-skills@codex-workbench
```

## 开发方向

| 部分 | 约定 |
| --- | --- |
| 前端 | TypeScript、React、Vite，统一语义主题与基础组件 |
| 后端 | Node.js、TypeScript，暂不使用 C# |
| 插件界面 | MCP App／Widget，或在 Codex 内置浏览器打开的 Web 页面 |
| 宿主接入 | 按需选择 Global、Thread、File、工具、资源及其他官方扩展点 |
| 跨平台 | Windows、macOS；普通 JS 共用实现，原生能力单独适配 |
| 主题 | 明亮与暗色；宿主内跟随宿主，Web 无宿主信号时跟随系统 |
| 组织方式 | pnpm workspace，每个插件独立交付，按实际需求提取共享代码 |
| 安装与分发 | 远程 Git marketplace，用户添加商城后安装插件，无需下载 ZIP 或自行构建 |

不是每个插件都需要界面或全部入口。业务功能在对应任务中选型，具体 SDK 版本与兼容性通过实际验证确定。

## 从这里开始

- [开发 Agent 执行规则](AGENTS.md)
- [项目开发 Skill](.agents/skills/workbench-plugin-development/SKILL.md)
- [技术栈、模块边界与目录约定](.agents/skills/workbench-plugin-development/references/architecture.md)
- [界面形式与扩展点选型](.agents/skills/workbench-plugin-development/references/extensions.md)
- [Codex 官方界面与 Windows／macOS 可视化参考](docs/references/codex-plugin-ui/README.md)
- [工程、检查与交付约定](.agents/skills/workbench-plugin-development/references/engineering.md)
- [贡献流程](CONTRIBUTING.md)
- [跨机移交与新机复验](docs/development-handoff.md)

在 Codex 中可使用 `$workbench-plugin-development` 选择插件形式和实现方案。项目级 Skill 位于 `.agents/skills/`，可随仓库一起维护。

## 本地检查

准备 Node.js 24 和 `package.json` 声明的 pnpm 版本，然后运行：

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm check
pnpm build
```

`test` 包括仓库与插件测试，`check` 包括文本检查和 TypeScript 检查，`build` 更新商城所需运行文件。只检查仓库文本时，也可直接执行：

```sh
node --test tooling/check-repository.test.mjs
node tooling/check-repository.mjs
```

文本检查覆盖编码、换行、JSON、Markdown 本地链接与 Skill 基础结构。仅在推送 Git 标签（tag）时，GitHub Actions 才在 Windows 和 macOS 上运行测试、类型检查和运行文件一致性检查；普通分支推送和 Pull Request 不触发。自动检查不替代真实宿主验收。

## 当前目录

```text
.agents/skills/     项目开发 Skill 及其参考
.agents/plugins/    远程商城目录
.github/           Issue／PR 模板与双平台 CI
plugins/           插件源码、Skills 与可直接运行的资源
tooling/           跨平台仓库检查工具
AGENTS.md          开发 Agent 执行规则
CONTRIBUTING.md    开发与提交流程
```

后续按真实复用需求提取 `packages/`，具体结构见项目 Skill。

## License

本项目自有内容采用 [MIT License](LICENSE)。保留的上游参考素材及其来源见 [第三方声明](THIRD_PARTY_NOTICES.md)。
