# CodexWorkbench 开发约定

## 项目 Skill

规划、开发或评审工作台插件前，使用 [workbench-plugin-development](.agents/skills/workbench-plugin-development/SKILL.md)，按任务读取其参考。技术栈、扩展点与工程约定由该 Skill 维护；本文件只保留仓库执行规则。

编写、修改或评审本仓库的 Skill 时，先读取并使用 [luming-writing-style](plugins/luming-skills/skills/luming-writing-style/SKILL.md)。按它的写作约定处理技能名称、触发描述、正文、界面简介和默认提示词。

当前用户的明确要求优先于项目指导性约定。尚未确定的业务细节在对应任务中澄清，不把建议或参考项目的做法直接升级为全仓库要求。

## 交付报告

浏览器 E2E 报告按 [playwright-e2e-report](.agents/skills/playwright-e2e-report/SKILL.md) 生成 Playwright HTML，保留同次执行的真实截图、附件和测试结果。

交付修复、功能或 PR 验收报告时，使用 Luming Skills 的 [$luming-delivery-report](plugins/luming-skills/skills/luming-delivery-report/SKILL.md) 和随附的离线 HTML 模板。有对应的 Playwright 运行记录时，从验收项链接到该次运行。

跨机接续时使用[移交说明](docs/development-handoff.md)。报告和验收附件留在 `artifacts/`，按需随移交资料复制。

## 项目边界

- 以现有 Codex 桌面端为宿主，开发可组合的本地插件。
- Windows、macOS 都是目标平台；普通 JavaScript／TypeScript 共用跨平台实现，涉及原生能力时再隔离适配。
- 前端 TypeScript、React、Vite；后端 Node.js、TypeScript；pnpm workspace。暂不使用 C#。
- 界面按需选择 MCP App 或内置浏览器 Web，支持明暗主题。Global／Thread／File 入口、显示方式与 MCP 传输方式分别设计。
- 按实际需要建立插件和共享包，不生成没有用途的空框架。
- 用户内容、凭据与运行数据放在源码和安装目录之外，不提交到 Git。
- 插件默认通过远程 Git marketplace 安装，不制作 ZIP 安装包；安装必需的预构建运行资源纳入 Git，最终用户无需先构建源码。

## 资料与代码查询

- 技术文档查询遵循全局约定；项目接入所需资料与证据要求见项目 Skill 的“查询与证据”。
- 源码结构、符号定位、调用链、影响范围和修改前上下文查询，优先使用 CodeGraph。调用时显式传入当前仓库的绝对 `projectPath`，核对返回路径及索引新鲜度，避免误用其他项目的默认索引。
- CodeGraph 已返回且未标记过期的源码直接复用，不再机械重复搜索或读取。文档、配置、索引未覆盖的内容，以及索引缺失、查询失败或标记过期的相关文件，再用 `rg`／直接读取补足，并简要说明回退原因。
- 索引缺失不阻塞开发；不因代码查询自动安装工具或重建索引。
- 区分文档支持与实际验证，不把 Windows 检查通过表述为 macOS 或宿主功能已验证。

## 修改与检查

- 实施前确认目标和范围已有充分依据；影响业务行为、数据归属或公开契约的关键歧义先澄清。讨论与评审不自动转为修改，已有约定能确定的常规细节自主处理。
- 先查看 Git 状态，保留用户已有修改，控制本次变更范围。
- 共享业务逻辑和公开契约；不直接修改其他插件拥有的数据库。
- 新增、升级依赖时维护锁文件，记录实际运行要求，避免依赖开发机绝对路径或全局安装。
- 当前检查命令为 `pnpm test`、`pnpm check`；`pnpm build` 更新插件商城运行资源。源码变更影响运行资源时，重新构建并验证可独立启动；任务授权提交时，将对应运行资源与源码一并纳入提交。
- Studio II 基础控件开发时持续运行 Web 包的 Lint 和契约测试。发现导入、公开句柄、测试或 I/O 边界漏拦时，先加复现用例，再修规则并复测。提交涉及控件、公开接口、规则或契约测试的改动前，审查暂存差异中的越界行为，并通过 `pnpm --filter @codexworkbench/luming-studio-ii-web build`。
- Studio II 新业务 Surface 的前后端均实行 Lint 先行。先按公开契约、依赖方向和 I/O 归属建立两端规则及正反例，确认越界能阻断对应包的 `build`，再实现业务。开发中发现漏拦时，先补反例和规则，复测通过后继续。
- 纯文档或 Skill 修改检查文本、引用和规则一致性；修改 Skill 另检查 frontmatter 与 UI 元数据。未影响运行资源时，不因此重建或重装插件。
- 有续接价值的决策和长任务状态按项目 Skill 及时落盘，优先更新已有记录；设计文档放在 `artifacts/<plugin-id>/<version>/`，按需且不提交，不为每次小修改新建设计文档。
- 当前文献插件位于 `plugins/agentero-library/`；基础仓库检查不能代替插件测试、商城安装与宿主验收。

## Git 与发布

- 新建工作分支默认使用 `codex/` 前缀，主分支为 `main`。
- 提交采用 Conventional Commits；scope 可使用插件 ID，保持提交内容相关。
- 提交前检查暂存内容和差异；不提交缓存、中间构建产物、用户数据或密钥。商城安装所需运行文件按工程约定纳入 Git。
- 提交、推送、安装和发布按当前任务授权执行，不从参考仓库继承自动提交指令。
- 交付时说明实际改动、检查结果和未验证范围。
