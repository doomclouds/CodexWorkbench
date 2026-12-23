---
version: alpha
name: Luming Teams
description: 鹿鸣团队的成员与提供方管理、批次目录、任务详情及内联协作卡片。
colors:
  primary: "{colors.light.accent}"
  light:
    canvas: "#FBFAF7"
    chrome: "#FFFFFF"
    surface: "#FFFFFF"
    soft: "#F4F4F1"
    hover: "#F4F4F1"
    text: "#191812"
    muted: "#64635D"
    accent: "#3859FF"
    accent-text: "#FFFFFF"
    accent-hover: "#314CD9"
    accent-pressed: "#2A41B6"
    selected: "#EEEEEB"
    selected-text: "#191812"
    success: "#177052"
    success-surface: "#E3F6ED"
    warning: "#89500B"
    danger: "#B32A31"
    required: "#A33444"
    backdrop: "#00000066"
    border: "#E7E7E5"
    control-border: "#868680"
    focus: "#2B4DF8"
    shadow: "#2224281F"
    ink: "#2A2923"
    ink-text: "#FFFFFF"
    ink-hover: "#42413A"
    ink-pressed: "#191812"
    link: "#2546CF"
    activity: "#0868BD"
    awaiting: "#7040BB"
  dark:
    canvas: "#141412"
    chrome: "#232321"
    surface: "#2D2D2B"
    soft: "#232321"
    hover: "#373735"
    text: "#F1F1EF"
    muted: "#B8B8B6"
    accent: "#97A8FE"
    accent-text: "#131A38"
    accent-hover: "#B1BDFD"
    accent-pressed: "#7A90FE"
    selected: "#424240"
    selected-text: "#F1F1EF"
    success: "#83DCB6"
    success-surface: "#193D33"
    warning: "#FFC075"
    danger: "#FF979C"
    required: "#FF9996"
    backdrop: "#00000088"
    border: "#424240"
    control-border: "#919397"
    focus: "#7A90FE"
    shadow: "#00000055"
    ink: "#F1F1EF"
    ink-text: "#191812"
    ink-hover: "#E1E2DD"
    ink-pressed: "#D1D2CD"
    link: "#A7B6FF"
    activity: "#64B9FF"
    awaiting: "#C59AFF"
typography:
  text-xs:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 12px
  text-sm:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 13px
  text-md:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 14px
  text-lg:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 16px
  text-xl:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 18px
  text-section:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 20px
    fontWeight: 600
  text-brand:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 29px
    fontWeight: 900
  text-brand-compact:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 22px
    fontWeight: 900
  text-page:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 32px
    fontWeight: 600
  text-display:
    fontFamily: "'Songti SC', 'Noto Serif CJK SC', SimSun, serif"
    fontSize: 44px
    fontWeight: 400
spacing:
  hairline: 1px
  focus-ring: 2px
  focus-offset: 2px
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-6: 24px
  space-8: 32px
  control-height: 36px
  icon-size: 18px
  toolbar-height: 48px
  rail: 64px
  compact-rail: 56px
  avatar: 32px
  profile: 48px
  touch: 44px
  tool-size: 40px
  tool-gap: 4px
  edge: 8px
  sidebar: 260px
  row: 64px
rounded:
  control: 8px
  item: 12px
  panel: 16px
  pane: 24px
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  tool-appear:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.19, 1, 0.22, 1)
  dialog-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: ease-out
  view:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.19, 1, 0.22, 1)
  notice:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.19, 1, 0.22, 1)
  save-confirm:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  loading-hint:
    duration: 120ms
    delay: 120ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  busy-spin:
    duration: 800ms
    delay: 0ms
    timingFunction: linear
components:
  administrator-light:
    backgroundColor: "{colors.light.canvas}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-md}"
  rail-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    width: "{spacing.rail}"
  directory-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    width: "{spacing.sidebar}"
  member-row-light:
    rounded: "{rounded.item}"
    height: "{spacing.row}"
    typography: "{typography.text-lg}"
  current-item-light:
    backgroundColor: "{colors.light.selected}"
    textColor: "{colors.light.selected-text}"
    rounded: "{rounded.item}"
  menu-item-hover-light:
    backgroundColor: "{colors.light.hover}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.item}"
  task-card-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.item}"
  caption-light:
    backgroundColor: "{colors.light.soft}"
    textColor: "{colors.light.muted}"
    typography: "{typography.text-xs}"
  menu-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
  dialog-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
    typography: "{typography.text-xl}"
  required-mark-light:
    textColor: "{colors.light.required}"
    backgroundColor: "{colors.light.canvas}"
    typography: "{typography.text-md}"
  text-field-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.control}"
    height: "{spacing.control-height}"
  create-light:
    backgroundColor: "{colors.light.ink}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
    size: "{spacing.tool-size}"
  button-primary-light:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  create-hover-light:
    backgroundColor: "{colors.light.ink-hover}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
  button-primary-hover-light:
    backgroundColor: "{colors.light.accent-hover}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  create-pressed-light:
    backgroundColor: "{colors.light.ink-pressed}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
  button-primary-pressed-light:
    backgroundColor: "{colors.light.accent-pressed}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  status-success-light:
    backgroundColor: "{colors.light.success-surface}"
    textColor: "{colors.light.success}"
    typography: "{typography.text-sm}"
  warning-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.warning}"
  danger-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.danger}"
  link-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.link}"
  group-activity-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.activity}"
  group-awaiting-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.awaiting}"
  control-border-light:
    backgroundColor: "{colors.light.control-border}"
  focus-light:
    backgroundColor: "{colors.light.focus}"
  border-light:
    backgroundColor: "{colors.light.border}"
  backdrop-light:
    backgroundColor: "{colors.light.backdrop}"
  shadow-light:
    backgroundColor: "{colors.light.shadow}"
  heading-light:
    typography: "{typography.text-page}"
  section-light:
    typography: "{typography.text-section}"
  empty-title-light:
    typography: "{typography.text-display}"
  administrator-dark:
    backgroundColor: "{colors.dark.canvas}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-md}"
  rail-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    width: "{spacing.rail}"
  directory-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    width: "{spacing.sidebar}"
  member-row-dark:
    rounded: "{rounded.item}"
    height: "{spacing.row}"
    typography: "{typography.text-lg}"
  current-item-dark:
    backgroundColor: "{colors.dark.selected}"
    textColor: "{colors.dark.selected-text}"
    rounded: "{rounded.item}"
  menu-item-hover-dark:
    backgroundColor: "{colors.dark.hover}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.item}"
  task-card-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.item}"
  caption-dark:
    backgroundColor: "{colors.dark.soft}"
    textColor: "{colors.dark.muted}"
    typography: "{typography.text-xs}"
  menu-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
  dialog-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
    typography: "{typography.text-xl}"
  required-mark-dark:
    textColor: "{colors.dark.required}"
    backgroundColor: "{colors.dark.canvas}"
    typography: "{typography.text-md}"
  text-field-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.control}"
    height: "{spacing.control-height}"
  create-dark:
    backgroundColor: "{colors.dark.ink}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
    size: "{spacing.tool-size}"
  button-primary-dark:
    backgroundColor: "{colors.dark.accent}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  create-hover-dark:
    backgroundColor: "{colors.dark.ink-hover}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
  button-primary-hover-dark:
    backgroundColor: "{colors.dark.accent-hover}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  create-pressed-dark:
    backgroundColor: "{colors.dark.ink-pressed}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
  button-primary-pressed-dark:
    backgroundColor: "{colors.dark.accent-pressed}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  status-success-dark:
    backgroundColor: "{colors.dark.success-surface}"
    textColor: "{colors.dark.success}"
    typography: "{typography.text-sm}"
  warning-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.warning}"
  danger-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.danger}"
  link-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.link}"
  group-activity-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.activity}"
  group-awaiting-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.awaiting}"
  control-border-dark:
    backgroundColor: "{colors.dark.control-border}"
  focus-dark:
    backgroundColor: "{colors.dark.focus}"
  border-dark:
    backgroundColor: "{colors.dark.border}"
  backdrop-dark:
    backgroundColor: "{colors.dark.backdrop}"
  shadow-dark:
    backgroundColor: "{colors.dark.shadow}"
  heading-dark:
    typography: "{typography.text-page}"
  section-dark:
    typography: "{typography.text-section}"
  empty-title-dark:
    typography: "{typography.text-display}"
---

# Luming Teams · 鹿鸣团队

## Overview

按 [Google DESIGN.md](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md) 的 alpha 格式编写，YAML 记录取值，正文说明使用条件。管理面板和任务卡片以 [Studio II 设计规范](../luming-studio-ii/DESIGN.md) 和工作台实屏为参照。功能边界以 [SPEC.md](SPEC.md) 为准。

**管理 MCP App 只有 [Thread 入口](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)。** 在当前对话的内容标签栏选择「＋ → 鹿鸣团队」，在对话旁编辑成员和提供方。不要注册 Global 入口、插件设置动作或另一个管理弹窗。宿主决定对话和内容面板的相对位置。用户在原生输入框选职位、发任务，内联卡片只显示该次委派的进展和验收结果。

每个对话独立保留页签、选中项、滚动位置与未保存草稿。成员和提供方跨项目共用。另一个对话或 Astra 保存后，管理页重新读取新值。有本地修改时保留草稿并核对差异，不能静默覆盖。打开标签页不启动成员，也不自动探测提供方。只允许在已核实授权的当前项目查看任务历史。其他项目只给出绑定提示，不展示任务内容。目录不明确时显示「请回到对应项目查看任务」。

## Colors

内联卡片保留宿主指定的不透明背景时，状态文字与焦点环沿用该背景对应的明暗配色。只收到主文字色时配以相应的深色或浅色面。背景含透明度、无法判色或宿主撤回配色时，跟随宿主当前主题。

- 管理区的图标栏和目录栏用 chrome，主面用 canvas，输入框、菜单和确认窗用 surface。soft 为辅助分组。明色主面略暖，暗色主面比目录更深。内联卡片随宿主主题，面与文字优先采用宿主提供的可读配对。不得把基础值相同的角色合并。
- 目录当前项用 selected 与 selected-text，悬停用 hover。新建按钮用 ink，保存和提交用 accent，链接用 link，键盘焦点用 focus。蓝色不整行铺底。避免品牌渐变和发光边框。
- **主题由 Codex 统一控制。** Thread 面板、菜单、确认窗和内联卡片均在首次加载和宿主上下文变化时同步主题与样式变量。宿主仅更新主题时保留样式变量。提供新变量集合时移除已撤回的值。插件不保存独立偏好，不提供日月按钮、主题菜单或额外切换快捷键。切换时保持草稿、焦点、滚动位置、选中成员和卡片展开状态，不触发保存、派发或诊断。原生职位候选由宿主绘制。
- 成员头像依次为蓝鲸、黄鸡、猫头鹰、狐狸、青蛙、兔子、熊猫和小熊。「更换头像」打开选择窗，宽度足够时排一行，空间不足时每行四个。打开时聚焦当前头像，选中后只更新草稿，Esc 关闭不改值，关闭后还焦到入口。列表、编辑、候选和任务卡片使用同一套扁平图形。颜色只区分身份，不代表能力、状态或模型。宿主不显示图片时仍保留职位名。
- 明暗两套主题中，下拉菜单的文字和底色同时使用 text 与 surface。已保存值在读取可选项前保持可读。没有可选模型时保留原值，点击「刷新模型」后再选择。禁用按钮、菜单项和字段用 muted 表达，不叠加透明度。
- 必填星号紧随字段名，间距 4 px，使用 required 色。标签本身保持正文色。控件保留原生 required 语义，星号对读屏隐藏。校验失败时用 danger 描边和文字说明原因。
- 成功使用 success，需核对使用 warning，明确错误使用 danger。每种状态都带文字，图标承担补充区分。浅描边 border 只分隔；表单需要清楚边界时用 control-border。

## Typography

本地系统字体沿用 Studio II。常规界面文字 14 px，辅助文字 12 或 13 px，列表主项与内联任务标题 16 px，弹窗标题 18 px，分区标题 20 px，桌面右侧主标题 32 px。宋体只用于首用空状态的欢迎语，常规表单、状态和验收结论用无衬线。中英文混排留足行高。路径、模型原始值可换行，不能靠缩小字号解决截断。

除 `text-display` 外，各文字角色的 `fontFamily` 与 `text-md` 一致。生成主题时检查这一约束，修改共享字体需同步全部常规角色。

导航栏的 L 沿用 [Studio II 字标](../luming-studio-ii/apps/web/src/surfaces/workbench/workbench-rail.css)。透明底，跟随正文颜色，使用 900 字重的斜体和单倍行高。桌面 29 px，横排窄窗 22 px。

## Layout

- 按 Thread 内容区实际宽度排版，不把宿主导航和对话列计入。宽窗用 64 px 图标栏，放 L 标识、任务、成员和提供方三个图文页签。中部 260 px 目录栏顶部为 Luming Teams，按当前页签提供 40 px 墨色加号，分别命名为「添加成员」或「添加提供方」。下方为对应目录。右侧为距外边缘 8 px、内边距 32 px 的单一圆角主面。沿用 Studio II 的目录结构，不搬入作品、回收站、主题按钮或画布工具。
- 列表和详情独立滚动。导航顺序为「任务」「成员」「提供方」。成员只管理身份、职责、模型和权限。任务目录显示宿主当前项目，搜索批次、任务或成员，可按状态筛选。已打开的批次离开筛选结果后，继续显示该批次的最新进展和返回入口。同步失败时提示数据可能过期，仍可查看上次结果并重试。窄窗从目录进入批次，再进入单项详情。高度不超过 420 px 时，任务目录省去重复的品牌标题，先显示项目名。宽度不超过 690 px 的短窗把搜索框与状态筛选排在同一行。长项目名在独立区域换行，必要时滚动查看末尾，不得与搜索框重叠。
- 宽度 691 至 959 px 时图标栏缩到 56 px，目录宽 244 px，主面内边距 24 px。「提供方」保持一行，目录长名称均衡换行。690 px 及以下改为顶部横排「任务」「成员」「提供方」，列表与详情逐级进退，详情保留返回目录。 仅预览默认项时缩窄显示目录。进入编辑区后，即使未先点选目录，跨断点也保留当前详情、草稿、焦点和选区。
- 编辑页标题随详情实际宽度取 5%，下限 20 px、上限 32 px。单栏取 20 px。保留头像和完整标题，启用与更多操作成组，空间不足时整组移到下一行。高度不超过 420 px 时收紧垂直留白，成员头像使用目录尺寸，职责指令保留可滚动、可调高度的编辑区。复核 1220、960、720、691、690、450、390、320 px 和 420 × 345 px，跨断点检查长短名称，短窗普通名称的首字段完整可见，末字段可滚入编辑区。
- 内联任务卡片使用一个 12 px 圆角表面，16 px 内边距，紧凑模式 12 px。先读任务标题和当前状态，再读执行人、模型和最新进展。详情在原位置展开。宽度不足 360 px 时将状态换到标题下一行。窄至 270 px 仍可读完整状态和验收结论。单人任务和多人批次各自只占一张卡片。
- Codex 拥有菜单、导航、窗口控件、内容标签、职位候选框和输入框。插件不重复绘制标签或关闭控件。Windows 与 macOS 的顶栏分别以[宿主对照](../../docs/references/codex-plugin-ui/README.md)为准。

## Elevation & Depth

主面贴合目录，两者只用色差和细线分开。表单与任务行不叠卡片。菜单靠近触发器，使用 surface、1 px border 和轻阴影，空间不足向上翻转。只有确认窗使用遮罩和独立焦点范围。内联卡片服从宿主的边框策略，避免双框。

## Shapes

输入、按钮与头像底板圆角 8 px，导航选中项、工具与内联卡片 12 px，弹层和确认窗 16 px，管理主面 24 px。图标以 18 px 细线为主，成员列表头像 32 px，详情头像 48 px。触控目标至少 44 px，视觉图标无需同步放大。

## Motion & Micro-interaction

沿用 Studio II 的 motion 取值。控件状态用 state-change，菜单用 surface-enter，确认窗用 dialog-enter，列表换详情用 view。保存成功回执才触发 save-confirm。超过 loading-hint.delay 才显示等待提示。只在允许动效时使用 busy-spin。滚动、异步进度和状态文本不重复触发入场动画。减少动效时立即呈现终态。

Tab 顺序与阅读方向一致。方向键切换页签，Enter 或空格激活，Esc 先关最上层菜单并还焦。输入法组字期间保留确认键。焦点环 2 px，外偏移 2 px。卡片展开不挪动焦点，刷新不折叠内容。复制或新增后将焦点移到职位名称。离开有未保存修改的表单前提供继续编辑或放弃更改，写入失败保留输入。

页签纵排时用上下键、横排时用左右键，读屏方向与实际布局一致。键盘提交后焦点留在保存反馈上，后续刷新不得抢走编辑焦点。任务阶段变化由独立的状态区域播报，不改变「任务详情」的展开语义。

尝试离开未保存的表单时，确认窗注明草稿归属。「继续编辑」回到刚才修改的字段，必要时展开高级配置，保留光标和选区。最后改的是头像时，回到「更换头像」。Esc 或关闭优先返回原触发项。若窗口变窄使入口隐藏，回到可见的编辑位置。窄窗取消新建回到目录，取消已有配置的编辑回到标题。

核对版本冲突时先聚焦差异列表，连续回车不替用户选择。标题、差异摘要和决策按钮始终可见，只有中间列表滚动。可用方向键、翻页键和 End 读到末项，Esc 保留草稿。核对期间同一配置再有新版时，提示重新核对，焦点和滚动位置回到差异列表开头。无关刷新不打断核对。

## Voice & Content Strategy

使用动作和实际结果，例如「添加成员」「重新检测」「刷新模型」「保存更改」。不要将「已启用」写成「已连接」。未测试时显示「尚未检测」，失败时保留离线配置入口。模型显示名称来自提供方，保存原始值。「沿用会话配置」与提供方的默认选项分开。示例数据不构成支持承诺。

成员返回时显示「待验收」。只有主代理正式通过后才显示「验收通过」。失联提示「连接暂不可用，显示上次确认的状态」，与任务状态同时保留。显示可核实的步骤、时间和结论，不推算完成百分比、费用或剩余时间。

## Components

### 管理团队

| 控件 | 内容与行为 |
| --- | --- |
| 导航与搜索 | 三个页签共享选择样式。名称或简介筛选成员。无匹配提供清除搜索，首次无成员提供「添加成员」。新建时空白表单不写入数据库。 |
| 成员行 | 左头像，中部职位和模型，右侧更多菜单。目录和选择框共用模型显示名。同名的 DSH 选项优先用渠道区分，其他模型展示 ID 中不同的部分。没有实时目录时使用上次读取的名称或当前项目中匹配的执行记录，仍缺名称的 DSH 双元组默认展示模型段。成员目录中同名模型来自不同渠道时补上渠道，即使离线或筛选后只剩一项也保持可辨。DSH 的 `deepseek-official` 显示为「DeepSeek API」。已停用的旧渠道不再列为选项，旧成员提示重新选择模型或停用，刷新不会替用户更改配置。成员表单单列渠道，在「高级详情」中展开、选择和复制完整模型 ID。名称、渠道与原始 ID 均可搜索，展示和重开不触发模型探测。停用项保留在目录并附「已停用」，从候选中移除。更多菜单提供复制、排序和停用操作。 |
| 成员身份 | 页头把头像、职位与职责简介放在一起。用「编辑职位与简介」原位编辑，避免重复显示同一名称。新建和复制时直接进入编辑，名称必填且唯一。职责指令紧跟身份区，其后为执行配置和权限设置。 |
| 执行配置 | 双栏时渠道标签和渠道名对齐提供方控件首行，左侧说明换行不改变右侧位置。显示当前提供方最近发起的连接检测结果，不允许迟到的旧结果覆盖它。「查看提供方」定位到对应配置，离开脏表单前保护草稿，仅按已保存且启用的配置检查。模型初次刷新有选项时提示「请选择模型」。若刷新按钮仍有焦点且未选过模型，将焦点移到选择框。已有值、已移开焦点或切走成员时不强制转移。加载推理选项时保留模型焦点，空列表或失败允许重试，不默认选模型。 |
| 刷新模型 | 重新读取列表时，旧的推理选项与迟到回执失效。已选模型就是提供方本次返回的当前模型时，复用同次返回的推理选项。新建、复制或更改执行配置时，最新列表已移除的模型须重选，选择「沿用会话配置」也不能跳过这一步。 |
| 推理强度 | 换模型或复制成员后，原显式强度仍显示供核对。读取期间或未确认新组合可用时禁用保存。新选项支持原值就保留，否则提示重选或明确「沿用会话配置」。提供方的空字符串选项也须核对。仅改已有成员的职责等无关字段无需重新探测。 |
| 冲突对照 | 摘要标明差异和采用最新配置会放弃的本地修改。头像用同尺寸的原图与中文名称，分别标明当前草稿和最新配置。执行配置按整组比较，其他字段按实际更改判断。若启动路径或参数含明文凭据，对照时隐藏相应路径或整组参数，保留草稿供用户更正。 |
| 保存与冲突 | 成员及提供方保存栏常显「所有项目共享」，停用、删除确认也指出范围。项目历史不显示此提示。更改时才启用「保存更改」。取消恢复最近读到的值。失败时在固定栏显示原因，重名时标记名称字段并提供定位按钮，用户主动定位后才移动焦点。冲突核对按完整的提供方、模型与推理强度组合展示和保留，同一渠道的模型名称相同时，展示能区分两侧的模型标识。其他字段仍可独立合并。删除冲突明确未删除，提示核对目标后重新确认。停用影响下一次派发，已执行工作保持原快照。 |
| 首次委派 | 在有项目上下文的空团队保存首位已启用成员，且提供方可用时，在保存反馈旁说明回到对话输入 `@team`、选中鹿鸣团队后按 Tab、选择职位并发送任务。编辑其他内容、重新打开或已有任务后不再展示。保存不自动派发。 |
| 复制与删除 | 复制要求新名称，不携带绑定。无绑定、无任务才可删除。有历史时提供停用并说明原因。危险动作在确认窗写明成员名与结果。 |
| 提供方目录 | 同一目录容纳 DSH ACP、Codex ACP 等本机 ACP 配置。区分名称、服务状态、启用状态，显示最近检查及最近成功执行时间。「最近可用」不代表保持长连接。右上「＋」添加，选中行后在右侧直接编辑，更多菜单提供删除。示例中的 Codex ACP 不表示已有可直接使用的内置适配器。 |
| 添加与编辑提供方 | 名称、类型、启用、受信任的本机启动入口、逐项启动参数和超时。DSH 专属设置只在对应适配器显示。启用并保存后由面板按需自动维护。重新检测只握手，刷新模型单独探测，失败保留输入和已知目录。按渠道列出模型、数量和关联头像，DSH 同一渠道不再提供的模型仅在有成员引用时展示，标「模型已不可用」，排除在可用数量和新选项之外。整个渠道缺失时标「待确认」。分别显示可用、不可用和待确认数量、最近读取时间和上次完整更新时间。明确区分检测中、部分可用、需要认证、连接失败和已停用。被缩写的 ID 在下一行完整展示，可换行复制。引用头像与名称行对齐，可通过悬停、键盘或读屏取得名称。 |
| 删除与影响范围 | 确认框显示目标名、当前引用及影响。有成员、历史任务或会话引用时阻止删除提供方，列出关联成员并允许定位。没有引用时确认后只删本机配置。不得卸载程序、清空第三方会话或级联删成员。 |
| 操作渠道 | 用户在面板内直接编辑并保存，不要求通过聊天执行。Astra 只在用户明确要求时调用管理工具。两个渠道共用版本检查、约束和结果，草稿和确认状态各自独立。 |
| DSH 认证 | 显示 API Key 的系统凭据来源、配置状态和共享范围。只有已保存的受信任入口可以管理。设置和更新在本机密码框中完成，删除须本机确认。管理页不接收或回显密钥。未配置、读取失败、取消和已更改分别提示。已配置不代表已通过验证。 |
| 高级配置 | 启动脚本支持自动定位或指定可信绝对路径。控制请求和任务请求超时分别编辑，单位明确。已有任务或会话时，本机 ACP 的程序路径和参数只读，路径完整换行，允许键盘聚焦、选中和复制。连接诊断紧邻服务状态，模型读取错误归入可用模型。锁定后连接失败时，指引用户恢复原文件并重测或添加新提供方并复制成员。保留旧记录，禁止索取、显示或保存密钥。 |
| 任务目录与批次 | 按日期分组，展示标题、时间、成员和待处理或异常状态，全部通过时显示通过结果。同分钟内标题与摘要相同的批次显示到秒。单人任务同样可进入详情。成员按委派顺序排列，整行和常显「详情」进入同一任务。从宽窗默认批次直接打开任务也要跨断点保留详情和当前页签。窄窗打开批次后聚焦「返回任务目录」。详情左上返回原批次并聚焦对应行，右上按原顺序前后切换。到首尾时，将失效按钮上的焦点交给仍可用的翻页按钮。 |
| 任务详情 | 标题下保留当时的成员、模型、推理强度、权限和耗时。已交付默认进入「成员交付」，运行中默认进入「任务进展」。另有「任务要求」与「验收记录」。失败原因常显。主动页签选择不因刷新而改变。 |

### 权限

提供方页的「权限上限」和成员页的「默认权限」共用「只读」「工作区可读写」两种选择。仅 DSH 提供写选项，受限成员注明当前只读与保留的设置。保存前说明下一次执行和新建会话的影响。提高提供方权限上限或重新启用可写提供方时，列出可恢复写权限的关联成员和人数，分清已启用与已停用，并注明每次写入仍需明确授权。切换提供方或复制成员后权限回到只读。

### 协作卡片

收起卡片也能读到最新成员汇报。单人卡写明「成员汇报」、次数和时间，底栏左侧用低调的终端图标和短句展示工具活动，右侧保留「任务详情」。多人卡每行直接给出当前问题、验收结论、交付摘要或最近汇报，展开后原位读近期问答与执行记录。没有汇报时保留真实进度，不用命令次数推算完成比例。

成员提问时显示「等主代理回复」，主代理实际向用户征求决定后才显示「等你确认」。待投递和待成员确认分别显示。失联时优先标明状态无法核实，历史消息保留时间。刷新不抢焦点、不移动成员、不折叠已展开内容。

「任务进展」按发生顺序从新到旧展示汇报和问答，标记发信人、时间及实际投递状态。用「全部」「汇报」「问答」筛选，默认关闭「显示工具活动」。汇报、答复和计划完成不使用代表正式验收通过的成功标志。

打开历史卡片时先核对排队状态，核对期间显示「正在同步」。聚合卡片失联时，将尚未结束的成员标为「状态暂不可用」，引导用户从「任务」查看。保留已确认的终态和展开位置。

展开内容时为宿主自动调整高度预留 500 ms，期间不显示临时滚动条。若内容仍超出宿主可用高度，恢复原生滚动条。空间变化时按无滚动条的全宽重新测量，避免滚动条自身引发的换行占住可用宽度。始终允许滚轮和键盘滚动。

多人卡片以共同目标为标题，右侧汇总人数和进度。还有成员执行时，同时列出未通过、失败、取消和中断的人数。按委派顺序列出成员，左侧为头像、职位和任务，右侧是状态、耗时和展开箭头。执行中用 activity 蓝，待验收用 awaiting 紫，验收成功简写为「已通过」。每行可独立用键盘展开，更新不改变顺序、焦点或展开状态。展开后焦点环与模型首行之间留出空隙。详情展示模型、推理强度、近期时间线和可用的验收或异常信息。同一失败原因只完整写一次，保留终态和发生时间、核对现场提示及内容不同的活动。任务停止执行后固定耗时，不累计等待主代理验收的时间。

运行中使用旋转图标和计时，尊重减少动态效果设置。60 秒未收到更新显示最近活动时间，180 秒提示暂未收到新消息，不能据此断定任务失败。卡片显示最近六条执行事件，详情可展开至最近一百条。历史详情按 Markdown 排版任务文本，图片、链接和 HTML 仅作文字展示，禁止加载外部内容。管理面板在其他实例更新时保留正在编辑的草稿与原版本。

单人卡片顶部保留任务标题和带语义色的状态文字，状态用 600 字重。左侧头像固定占 32 px，右侧职位与已确认模型有空间时并排，换行后与职位左缘对齐，不留孤立竖线。「委派、交付、验收」三个里程碑始终可见，细线连接。已完成和未开始分别用辅助色实心点和空心点，重点突出当前或异常阶段，保留文字与符号。待验收时交付点已完成，进度写「等待主代理验收」。详情折叠时也保留失联提示。验收未通过时把通过数和未满足项摘要放在一起，窄至 360 px 及以下时详情入口另起一行。右下「任务详情」展开时间与可用的验收摘要。卡片仅用于阅读，取消、返工和验收沿用当前对话。缺少数据时省略该项。

| 业务状态 | 可见文字 | 标记和内容 |
| --- | --- | --- |
| queued | 排队中 | muted 时钟，显示等待成员 |
| running | 执行中 | link 活动环，显示实际阶段 |
| submitted | 待验收 | warning 时钟指向验收，交付已完成，验收仍在等待 |
| accepted | 验收通过 | success 对勾，展示通过数量与结论 |
| rejected | 验收未通过 | danger 叉号，展示未满足项摘要 |
| failed | 执行失败 | danger 感叹号，说明技术原因，无验收结论。若启动前即失败，模型名只能作为配置目标，不代表实际运行模型。 |
| cancelled | 已取消 | muted 停止标记，确认停止后才显示 |
| interrupted | 已中断 | warning 警示，先核对现场，部分回复不可验收 |

### 控件复用

按 Studio II 的 [基础控件](../luming-studio-ii/apps/web/src/ui/base/index.ts) 核对 Button、Tabs、TextField、TextArea、Select、ActionMenu、Dialog、ScrollRegion 和 StatusText。保持公开操作和语义取值一致。Teams 自身不从 Studio II 的私有源码目录导入实现。管理主面内不得重建宿主外壳。

## Do's and Don'ts

- 鼠标悬停、键盘焦点、当前项、按下、禁用、保存中、失败和重试都要有独立可辨认的反馈。区分断开连接、执行失败和验收未通过。
- 从「＋ → 鹿鸣团队」开始验证首次配置、保存重开、两处编辑冲突、停用与历史可读性，再用同一职位核对原生引用和卡片。切换明暗模式时保留草稿、焦点和展开状态。
- 不新增群聊、独立输入框、权限提升按钮或手工会话 ID。卡片不提交验收。没有可核实的授权时，不展示其他项目的任务详情。
- YAML 变更后在插件目录运行 `pnpm check:design`。检查排版、焦点与操作顺序仍需真实界面验证。
