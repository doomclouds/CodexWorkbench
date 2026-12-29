# CodexWorkbench

基于 Codex 桌面端的个人工作台插件集合，面向 Windows 和 macOS。通过可组合的本地工具、界面与工作流，逐步形成自己的工作环境。

[Luming Studio II](plugins/luming-studio-ii/README.md) 支持在 Codex 对话面板和 Web 工作台中编辑白板、独立 HTML 页面、文档和表格工作簿。

[鹿鸣团队 · Luming Teams](plugins/luming-teams/README.md) 可以把只读任务委派给指定职位。先从对话标签栏的「＋」配置本机 ACP 提供方与成员，再在输入框里用 `@team` 选择职位。成员按项目延续会话，内联卡片显示进度和主代理的验收结果。

[Luming Skills](plugins/luming-skills/README.md) 把一套 AI 工程方法论落实为 30 项技能。可以用 `$luming-setup` 按项目的技术栈建立开发规范，验证检查能否拦住违规。也可以手动点名 `$luming-skill-router` 并附上任务，让鹿鸣推荐或使用合适的方法。先读[工程愿景](plugins/luming-skills/VISION.md)，了解我们希望 AI 如何独立判断、挑战现有设计并验证成果。遇到有取舍的需求，可以比较几种做法，再用 ImageGen 对照现有界面画出原型。用[界面与交互审查](plugins/luming-skills/skills/luming-ui-review/SKILL.md)分别检查产品设计、交互设计、视觉设计和真实使用体验。准备跨模块开发时，可以先设计接口、状态归属和验收方法，核对代码名称能否准确表达行为。提交前可手动审查同一份改动的架构和代码。用[交付审阅报告](plugins/luming-skills/skills/luming-delivery-report/SKILL.md)在改动前保留现场，交付后离线核对截图、录屏和实测结果，逐项提出审阅意见。其他工程技能可用来审查变更影响、优化运行性能、核验性能数据、核实现有 Lint 规则、为新约定设计护栏，以及排查反复出现的错误。

## 安装插件

在 Codex 中添加远程商城 `https://github.com/doomclouds/CodexWorkbench`，然后选择要安装的插件。使用 CLI 时，先添加商城，再按需运行对应的安装命令。

```sh
codex plugin marketplace add doomclouds/CodexWorkbench --ref main
```

| 插件 | 商城分类 | 安装命令 |
| --- | --- | --- |
| Luming Studio II | Creativity | `codex plugin add luming-studio-ii@codex-workbench` |
| Luming Skills | Developer Tools | `codex plugin add luming-skills@codex-workbench` |
| Luming Teams | Developer Tools | `codex plugin add luming-teams@codex-workbench` |

已添加商城时可用 `codex plugin marketplace upgrade codex-workbench` 刷新目录。插件列表以远端 `main` 为准。Teams 需要 Node.js 24 及用户配置的本机只读 ACP 提供方，具体要求见[安装和首次使用](plugins/luming-teams/README.md#安装)。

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

文本检查覆盖编码、换行、JSON、Markdown 本地链接与 Skill 基础结构。推送 Git 标签（tag）时，GitHub Actions 在 Windows 和 macOS 上执行测试、类型检查、构建、Studio II 和 Teams 的运行包一致性检查及浏览器回归。普通分支推送和 Pull Request 不触发。构建后可分别执行 `pnpm test:studio-ii-release` 和 `pnpm test:teams-release`。自动检查不替代真实宿主验收。

### Studio II 与 Teams 的联合工具预算

用 `pnpm check:mcp-budget` 一起检查两个插件的商城运行包。改过工具定义时先构建对应插件，源码改动才会反映在检查结果里。仓库的 `pnpm check`、`pnpm test`、`pnpm build` 和两个插件的 `build:runtime` 均运行联合检查。检查使用临时数据目录，读取 MCP 握手与完整工具列表，不调用模型。

两个插件对模型可见的工具合计最多 **55,000 个 UTF-8 字节**，单项最多 8,000 字节。任一原有工具缺失也会失败。优先缩短公共说明和冗余描述，保持权限、调用条件与验收要求清楚。新增工具自动计入总量，确认对外提供后将名称加入[必备清单](tooling/check-mcp-budget.mjs)。

口径参考 [Codex 0.179.0 的工具可见性判定](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/src/mcp_tool_exposure.rs#L203-L225)和[工具定义序列化](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/src/tools/handlers/mcp.rs)。检查在合并命名空间之前逐工具计入名称、说明、插件归属和规范化后的参数。每个可见工具都会计入一次公共说明，限应用界面的工具不计。超长描述和大型 Schema 按宿主裁剪前的长度保守估算。宿主的 64,000 字节上限由 Agent 插件共享，额外安装的其他插件可能占用剩余空间。宿主升级或新增插件时应复核实际发往模型的工具清单。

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

本项目自有内容采用 [MIT License](LICENSE)。第三方素材和组件的来源、版权及许可见[Codex 界面参考](docs/references/codex-plugin-ui/README.md#来源与许可)、[Luming Skills](plugins/luming-skills/README.md#上游许可)、[Luming Studio II](plugins/luming-studio-ii/README.md#第三方组件与补丁)和 [Luming Teams](plugins/luming-teams/README.md#运行组件与许可)。
