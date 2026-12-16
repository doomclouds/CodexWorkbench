# CodexWorkbench 开发约定

## 项目 Skill

规划、开发或评审工作台插件前，使用 [workbench-plugin-development](.agents/skills/workbench-plugin-development/SKILL.md)，按任务读取其参考。技术栈、扩展点与工程约定由该 Skill 维护；本文件只保留仓库执行规则。

设计、修改或评审 Studio II 界面前，先读 [Studio II 设计规范](plugins/luming-studio-ii/DESIGN.md)。复用共享控件和语义 Token。调整皮肤、共享样式或交互规则时，同步更新 YAML 取值和正文中的使用条件。

在 `plugins/luming-studio-ii/` 用项目锁定的 Google `@google/design.md` 工具。`pnpm exec designmd spec` 查看格式，`pnpm exec designmd lint DESIGN.md` 检查规范。改完取值运行 `pnpm design:sync` 生成主题 CSS，随规范一起交付。用 `pnpm check:design` 核对规范与生成结果，Web Lint 也会执行。另在实际页面核对明暗模式、窄窗、键盘焦点和受影响的控件状态。

编写、修改或评审本仓库的 Skill 时，先读取并使用 [luming-writing-style](plugins/luming-skills/skills/luming-writing-style/SKILL.md)。按它的写作约定处理技能名称、触发描述、正文、界面简介和默认提示词。

当前用户的明确要求优先于项目指导性约定。尚未确定的业务细节在对应任务中澄清，不把建议或参考项目的做法直接升级为全仓库要求。

## 交付报告

浏览器 E2E 报告按 [playwright-e2e-report](.agents/skills/playwright-e2e-report/SKILL.md) 生成 Playwright HTML，保留同次执行的真实截图、附件和测试结果。

交付修复、功能或 PR 验收报告时，使用 Luming Skills 的 [$luming-delivery-report](plugins/luming-skills/skills/luming-delivery-report/SKILL.md) 和随附的离线 HTML 模板。有对应的 Playwright 运行记录时，从验收项链接到该次运行。

跨机接续时使用[移交说明](docs/development-handoff.md)。报告和验收附件留在 `artifacts/`，按需随移交资料复制。

## 项目边界

- 宿主、平台、技术栈与界面选型见[插件开发基线](.agents/skills/workbench-plugin-development/SKILL.md#已确定的约定)。按实际需要建立插件和共享包。
- 用户内容、凭据与运行数据放在源码和安装目录之外，不提交到 Git。
- 通过 Git marketplace 分发的插件须提交安装必需的预构建运行资源。

## 资料与代码查询

- 技术文档查询遵循全局约定。插件接入和跨平台验收见[查询与证据](.agents/skills/workbench-plugin-development/SKILL.md#查询与证据)。
- 源码结构、符号定位、调用链、影响范围和修改前上下文查询，优先使用 CodeGraph。调用时显式传入当前仓库的绝对 `projectPath`，核对返回路径及索引新鲜度，避免误用其他项目的默认索引。
- CodeGraph 已返回且未标记过期的源码直接复用，不再机械重复搜索或读取。文档、配置、索引未覆盖的内容，以及索引缺失、查询失败或标记过期的相关文件，再用 `rg`／直接读取补足，并简要说明回退原因。
- 索引缺失不阻塞开发；不因代码查询自动安装工具或重建索引。

## 修改与检查

- 在已授权范围内实施，数据归属或公开契约仍有关键歧义时先澄清。
- 先查看 Git 状态，保留用户已有修改，控制本次变更范围。
- 共享业务逻辑和公开契约；不直接修改其他插件拥有的数据库。
- 新增、升级依赖时维护锁文件，记录实际运行要求，避免依赖开发机绝对路径或全局安装。
- 当前检查命令为 `pnpm test`、`pnpm check`；`pnpm build` 更新插件商城运行资源。源码变更影响运行资源时，重新构建并验证可独立启动；任务授权提交时，将对应运行资源与源码一并纳入提交。
- Studio II 基础控件开发时持续运行 Web 包的 Lint 和契约测试。发现导入、公开句柄、测试或 I/O 边界漏拦时，先加复现用例，再修规则并复测。提交涉及控件、公开接口、规则或契约测试的改动前，审查暂存差异中的越界行为，并通过 `pnpm --filter @codexworkbench/luming-studio-ii-web build`。
- Studio II 新业务 Surface 的前后端均实行 Lint 先行。先按公开契约、依赖方向和 I/O 归属建立两端规则及正反例，确认越界能阻断对应包的 `build`，再实现业务。开发中发现漏拦时，先补反例和规则，复测通过后继续。
- 纯文档或 Skill 修改检查文本、引用和规则一致性；修改 Skill 另检查 frontmatter 与 UI 元数据。未影响运行资源时，不因此重建或重装插件。
- 有续接价值的决策和长任务状态按项目 Skill 及时落盘，优先更新已有记录。长期维护的 `DESIGN.md` 随插件源码管理。阶段性方案、试样和验收材料按需放在 `artifacts/<plugin-id>/<version>/`，不提交。
- 基础仓库检查不能代替插件测试、商城安装与宿主验收。

## Git 与发布

- 新建工作分支默认使用 `codex/` 前缀，主分支为 `main`。
- 提交采用 Conventional Commits；scope 可使用插件 ID，保持提交内容相关。
- 提交前检查暂存内容和差异；不提交缓存、中间构建产物、用户数据或密钥。商城安装所需运行文件按工程约定纳入 Git。
- 提交、推送、安装和发布按当前任务授权执行，不从参考仓库继承自动提交指令。
- 交付时说明实际改动、检查结果和未验证范围。
