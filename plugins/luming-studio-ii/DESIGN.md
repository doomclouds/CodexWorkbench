---
version: alpha
name: Luming Studio II
description: 本地作品库、白板、文档、HTML 页面与工作簿共用的暖色界面规范。浅色、暗色共用交互语义。
colors:
  primary: "{colors.light.accent}"
  light:
    canvas: "#F8F5F1"
    chrome: "#F5F0EB"
    surface: "#FFFDF9"
    soft: "#F2ECE6"
    hover: "#F2E7DE"
    text: "#2C2622"
    muted: "#655A53"
    accent: "#96482F"
    accent-text: "#FFFDF9"
    accent-hover: "#803922"
    accent-pressed: "#692F1D"
    selected: "#F3E1D6"
    selected-text: "#813921"
    success: "#3F6351"
    success-surface: "#E5EEE6"
    warning: "#81530E"
    danger: "#AE4038"
    backdrop: "#38291E29"
    document-desk: "#F3F1ED"
    board-solid: "#9D6229"
    board-ink: "#80501E"
    board-soft: "#F6E8D4"
    html-solid: "#78558E"
    html-ink: "#684381"
    html-soft: "#F0E6F6"
    workbook-solid: "#30745B"
    workbook-ink: "#235F49"
    workbook-soft: "#DEEEE4"
    document-solid: "#436C99"
    document-ink: "#345D86"
    document-soft: "#E1ECF6"
    workbook-primary: "#8A500E"
    workbook-primary-text: "#FFFDF9"
    workbook-primary-hover: "#713E06"
    workbook-tool-selected: "#EFDECA"
    workbook-tool-selected-hover: "#E8CCAA"
  dark:
    canvas: "#221E1B"
    chrome: "#28221D"
    surface: "#2D2621"
    soft: "#342B25"
    hover: "#45352D"
    text: "#F6EEE8"
    muted: "#C7B5A9"
    accent: "#EBAA92"
    accent-text: "#2C2622"
    accent-hover: "#F6BEA6"
    accent-pressed: "#D99376"
    selected: "#493129"
    selected-text: "#F5BBA3"
    success: "#A9CDB4"
    success-surface: "#34463A"
    warning: "#EFC17E"
    danger: "#FFA39E"
    backdrop: "#17110E88"
    document-desk: "#332D27"
    board-solid: "#965E29"
    board-ink: "#EDBB7B"
    board-soft: "#493625"
    html-solid: "#78568F"
    html-ink: "#D8B8ED"
    html-soft: "#403047"
    workbook-solid: "#346E56"
    workbook-ink: "#A6D6B9"
    workbook-soft: "#263E32"
    document-solid: "#446B91"
    document-ink: "#AFCEEC"
    document-soft: "#2C3949"
    workbook-primary: "#EFB775"
    workbook-primary-text: "#312216"
    workbook-primary-hover: "#FFD39D"
    workbook-tool-selected: "#503B29"
    workbook-tool-selected-hover: "#654931"
  work-type-on-solid: "#FFF9F4"
typography:
  text-xs:
    fontFamily: Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif
    fontSize: 12px
  text-sm:
    fontFamily: Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif
    fontSize: 13px
  text-md:
    fontFamily: Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif
    fontSize: 14px
  text-lg:
    fontFamily: Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif
    fontSize: 16px
  text-xl:
    fontFamily: Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif
    fontSize: 18px
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-6: 24px
rounded:
  control: 8px
  panel: 12px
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
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  dialog-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  save-confirm:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  busy-spin:
    duration: 800ms
    delay: 0ms
    timingFunction: linear
components:
  button-primary-light:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  button-primary-hover-light:
    backgroundColor: "{colors.light.accent-hover}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  button-primary-pressed-light:
    backgroundColor: "{colors.light.accent-pressed}"
    textColor: "{colors.light.accent-text}"
    rounded: "{rounded.control}"
  menu-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
  current-item-light:
    backgroundColor: "{colors.light.selected}"
    textColor: "{colors.light.selected-text}"
  work-card-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
  work-header-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    height: 56px
  work-header-compact-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    height: 55px
  workbench-light:
    backgroundColor: "{colors.light.canvas}"
    textColor: "{colors.light.text}"
    typography: "{typography.text-md}"
  card-metadata-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.muted}"
    typography: "{typography.text-xs}"
  selection-quote-light:
    backgroundColor: "{colors.light.soft}"
    textColor: "{colors.light.text}"
  menu-item-hover-light:
    backgroundColor: "{colors.light.hover}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.control}"
  text-field-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.control}"
  save-confirmation-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.success}"
    typography: "{typography.text-sm}"
  document-surround-light:
    backgroundColor: "{colors.light.document-desk}"
  dialog-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
  dialog-backdrop-light:
    backgroundColor: "{colors.light.backdrop}"
  dialog-title-light:
    typography: "{typography.text-xl}"
  status-warning-light:
    textColor: "{colors.light.warning}"
  status-error-light:
    textColor: "{colors.light.danger}"
  feedback-success-light:
    backgroundColor: "{colors.light.success-surface}"
  create-board-light:
    backgroundColor: "{colors.light.board-soft}"
    textColor: "{colors.light.board-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-board-empty-light:
    backgroundColor: "{colors.light.board-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-html-light:
    backgroundColor: "{colors.light.html-soft}"
    textColor: "{colors.light.html-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-html-empty-light:
    backgroundColor: "{colors.light.html-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-workbook-light:
    backgroundColor: "{colors.light.workbook-soft}"
    textColor: "{colors.light.workbook-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-workbook-empty-light:
    backgroundColor: "{colors.light.workbook-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-document-light:
    backgroundColor: "{colors.light.document-soft}"
    textColor: "{colors.light.document-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-document-empty-light:
    backgroundColor: "{colors.light.document-solid}"
    textColor: "{colors.work-type-on-solid}"
  workbook-primary-light:
    backgroundColor: "{colors.light.workbook-primary}"
    textColor: "{colors.light.workbook-primary-text}"
  workbook-primary-hover-light:
    backgroundColor: "{colors.light.workbook-primary-hover}"
    textColor: "{colors.light.workbook-primary-text}"
  workbook-tool-selected-light:
    backgroundColor: "{colors.light.workbook-tool-selected}"
  workbook-tool-selected-hover-light:
    backgroundColor: "{colors.light.workbook-tool-selected-hover}"
  button-primary-dark:
    backgroundColor: "{colors.dark.accent}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  button-primary-hover-dark:
    backgroundColor: "{colors.dark.accent-hover}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  button-primary-pressed-dark:
    backgroundColor: "{colors.dark.accent-pressed}"
    textColor: "{colors.dark.accent-text}"
    rounded: "{rounded.control}"
  menu-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
  current-item-dark:
    backgroundColor: "{colors.dark.selected}"
    textColor: "{colors.dark.selected-text}"
  work-card-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
  work-header-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    height: 56px
  work-header-compact-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    height: 55px
  workbench-dark:
    backgroundColor: "{colors.dark.canvas}"
    textColor: "{colors.dark.text}"
    typography: "{typography.text-md}"
  card-metadata-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.muted}"
    typography: "{typography.text-xs}"
  selection-quote-dark:
    backgroundColor: "{colors.dark.soft}"
    textColor: "{colors.dark.text}"
  menu-item-hover-dark:
    backgroundColor: "{colors.dark.hover}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.control}"
  text-field-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.control}"
  save-confirmation-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.success}"
    typography: "{typography.text-sm}"
  document-surround-dark:
    backgroundColor: "{colors.dark.document-desk}"
  dialog-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
  dialog-backdrop-dark:
    backgroundColor: "{colors.dark.backdrop}"
  dialog-title-dark:
    typography: "{typography.text-xl}"
  status-warning-dark:
    textColor: "{colors.dark.warning}"
  status-error-dark:
    textColor: "{colors.dark.danger}"
  feedback-success-dark:
    backgroundColor: "{colors.dark.success-surface}"
  create-board-dark:
    backgroundColor: "{colors.dark.board-soft}"
    textColor: "{colors.dark.board-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-board-empty-dark:
    backgroundColor: "{colors.dark.board-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-html-dark:
    backgroundColor: "{colors.dark.html-soft}"
    textColor: "{colors.dark.html-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-html-empty-dark:
    backgroundColor: "{colors.dark.html-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-workbook-dark:
    backgroundColor: "{colors.dark.workbook-soft}"
    textColor: "{colors.dark.workbook-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-workbook-empty-dark:
    backgroundColor: "{colors.dark.workbook-solid}"
    textColor: "{colors.work-type-on-solid}"
  create-document-dark:
    backgroundColor: "{colors.dark.document-soft}"
    textColor: "{colors.dark.document-ink}"
    rounded: "{rounded.control}"
    typography: "{typography.text-sm}"
  create-document-empty-dark:
    backgroundColor: "{colors.dark.document-solid}"
    textColor: "{colors.work-type-on-solid}"
  workbook-primary-dark:
    backgroundColor: "{colors.dark.workbook-primary}"
    textColor: "{colors.dark.workbook-primary-text}"
  workbook-primary-hover-dark:
    backgroundColor: "{colors.dark.workbook-primary-hover}"
    textColor: "{colors.dark.workbook-primary-text}"
  workbook-tool-selected-dark:
    backgroundColor: "{colors.dark.workbook-tool-selected}"
  workbook-tool-selected-hover-dark:
    backgroundColor: "{colors.dark.workbook-tool-selected-hover}"
---

# Luming Studio II

## Overview

Studio II 的主界面是作品库。打开已有项目，先让用户认出自己的作品，再提供新建、筛选、管理入口。进入白板、文档、HTML 页面或工作簿后，标题、返回、历史和分享的位置保持稳定。

本文件采用 [Google Labs DESIGN.md 规范](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md)。YAML 记录设计值，正文解释使用条件。Web 和 MCP 面板运行时通过 [应用样式入口](apps/web/src/app/app.css) 加载 [共享 Token](apps/web/src/ui/theme/tokens.css) 和 [暖色皮肤](apps/web/src/ui/theme/skins/warm.css)。构建不读取本文件。修改共享值时一起更新对应字段，并核对打包后的界面。

## Colors

`colors.light` 与 `colors.dark` 是同一组角色在两种模式下的值。去掉分组后，在名称前加 `--studio-ui-` 即为皮肤变量，如 `colors.dark.surface` 对应暗色的 `--studio-ui-surface`。两种模式共用的 `colors.work-type-on-solid` 对应 `--work-type-on-solid`。

| 使用位置 | 角色 | 应用方式 |
| --- | --- | --- |
| 工作区、顶栏、浮层 | canvas、chrome、surface | 工作区承载内容，顶栏提供导航，卡片与弹层使用更独立的底色。 |
| 正文、说明、分隔线 | text、muted、border | 时间、类型和次要说明用 muted。单靠边线辨识的输入框用 control-border。 |
| 主要动作 | accent、accent-text、accent-hover、accent-pressed | 前景和底色成对使用。变化时保留文字可读性，危险操作另用 danger。 |
| 当前项、悬停、焦点 | selected、selected-text、hover、focus | 当前目录和章节增加侧边标记。鼠标离开后保留选中，键盘焦点另加外框。 |
| 结果 | success、warning、danger | 对勾只在确认已保存时出现。错误说明保留失败原因和下一步。 |
| 作品类型 | board、html、workbook、document 的 solid、ink、soft | 新建、卡片、列表、菜单使用同一套图标和文字。[类型映射](apps/web/src/app/work-type-colors.css) 负责把类型转换为相应颜色。 |

`colors.primary` 是供单主题消费者使用的浅色主操作别名，指向 `colors.light.accent`。暗色使用 `colors.dark.accent`。下列线条、焦点、阴影和图标角色直接对应 CSS，不占用组件的背景或文字属性。

| 皮肤变量 | 浅色 | 暗色 |
| --- | --- | --- |
| `--studio-ui-border` | `#E1D7CF` | `#524039` |
| `--studio-ui-control-border` | `#897467` | `#AC9484` |
| `--studio-ui-grid` | `#EAE0D6` | `#493930` |
| `--studio-ui-focus` | `#A65940` | `#EFB79C` |
| `--studio-ui-shadow` | `#49302415` | `#0005` |
| `--studio-ui-canvas-grid` | `#80695726` | `#D2BFA72C` |
| `--studio-ui-canvas-rule` | `#C9B7A9` | `#79675B` |
| `--studio-ui-folder-clay` | `#B8755D` | `#D28D73` |
| `--studio-ui-folder-sage` | `#6D8A76` | `#98B59E` |
| `--studio-ui-folder-taupe` | `#918274` | `#B7A38F` |
| `--studio-ui-workbook-tool-selected-mark` | `#985A19` | `#F0B576` |

目前只有暖色皮肤。`data-theme` 表示明暗，沿用现有用户偏好、宿主和系统信号。新增皮肤时，在 `apps/web/src/ui/theme/skins/` 添加样式文件，按 `:root[data-skin='名称']` 覆盖角色，由 `tokens.css` 引入。将皮肤标记放到当前文档根节点，确保挂在 `body` 的弹层也能继承。皮肤选择入口和偏好保存尚未实现。

换肤前先核对[白板表头配色](apps/web/src/ui/domain/objects/table/table-paint.ts)。背景可以跟随 CSS，前景对比度仍使用脚本中的暖色色值。更换强调色时，用实际背景复算表头文字。白板内的文档与待办还会根据纸张覆盖局部变量，需要分别检查内容和工具栏。引用选区使用 `--studio-pick-*`，工作簿单元格选区使用 `--workbook-selection`，两者独立于主色。

## Typography

界面沿用系统字体栈。可用字体依次包含 Inter、Segoe UI、苹方、微软雅黑和系统无衬线。YAML 的五档字号对应 `--studio-ui-text-xs` 至 `--studio-ui-text-xl`。小号用于时间与说明，常规字号用于界面正文，较大字号用于标题。作品顶栏宽窗标题用 18 px，窄窗用 13 px。

文档正文、用户选择的表格字体、白板文字与 HTML 内容按作品自身样式显示。部分界面仍有独立字号，如作品卡片标题 15 px、分享导出标题 17 px，换字阶时需单独核对。

独立文档的纸张在明暗主题下都保持白色。引用卡片中的「查看来源」沿用共享按钮，文字和键盘焦点框使用纸面的 `--document-accent`，悬停和按下底色分别取 `--document-table-header` 和 `--document-rule`。用打包后的 Web 页面和 MCP 面板检查这些状态。任务的「前置任务」与「关联设计依据」分别选择，前者表示执行顺序，后者决定执行者能读到的材料。

## Layout

间距档位为 4、8、12、16、24 px，依次映射到 `--studio-ui-space-1/2/3/4/6`。同一组图标和文字应比两个独立操作组靠得更近。优先使用最接近的共享档位。保留定位、缩放、拖动命中区和编辑器排版需要的几何值。

- 工作台有作品时使用紧凑的新建入口，空目录提高创建入口的显著性。目录箭头只负责展开，点名称进入目录。
- 浏览项目根目录和子目录时，目录树、列表和卡片共用同一顺序。文件夹在前，作品在后，置顶作品先于普通作品。各组按名称升序，数字按数值比较，例如「第 2 章」排在「第 10 章」之前。同名时最近修改的在前，时间相同或都未知时按稳定标识排列。先排完整个目录，再分页。
- 顶栏常规高度为 56 px，窗口宽度不超过 690 px 时为 55 px。常规控件最小高度为 36 px，常用图标为 18 px。触控新建入口最小高度为 44 px。
- 用 1440、720、390 和 320 px 宽度检查布局。320 px 作品卡片使用单列。短窗口另查 420 × 345 下的白板选区工具是否可见、可点击。

## Elevation & Depth

先靠底色、边界和间距分层。浮层通过 `--studio-ui-elevation` 读取完整阴影，默认偏移与模糊为 `0 8px 26px`。皮肤提供阴影色 `--studio-ui-shadow` 和遮罩色 `--studio-ui-backdrop`。浮层靠近触发按钮，避免挡住正在编辑的选区。历史预览常驻只读提示和返回入口。

## Shapes

控件圆角取 `rounded.control`，对应 `--studio-ui-control-radius`。卡片和面板取 `rounded.panel`，对应 `--studio-ui-radius`。头像、圆点、拖动手柄与画布对象的圆角保留自身形状语义。导出与历史弹层目前仍有 14 和 16 px 的局部覆盖，不能假定改面板圆角就会全部跟随。

## Motion & Micro-interaction

| YAML 名称 | 运行时变量后缀 | 用途 |
| --- | --- | --- |
| state-change | state | 悬停、底色、边框变化。键盘焦点直接出现。 |
| tool-appear | tool | 选区工具条淡入、连接点响应。选框与指针同步。 |
| surface-enter | enter | 局部菜单或气泡出现。保持定位，不让整页滑动。 |
| dialog-enter | dialog | 对话框进场，遮罩与焦点立即生效。 |
| save-confirm | confirm | 只在收到成功回执后显示对勾。 |
| busy-spin | busy | 忙碌图标的单圈时间。启动页额外延迟 160 ms，避免短时闪烁。 |

运行时变量使用 `--studio-ui-motion-` 前缀。进入动画只在允许动效时播放。关闭、取消、输入、拖动、缩放和撤销权限不等待动画。开启减少动态效果后，仍要看得清状态和错误。协作提示、临时荧光笔消退与直接操控有独立时序，修改时分别检查。

临时荧光笔停留 3 秒后淡出。[放映样式](apps/web/src/surfaces/whiteboard-viewing/whiteboard-viewing.css) 与[笔迹移除计时](apps/web/src/surfaces/whiteboard-viewing/useViewingInk.ts) 都使用 450 ms，改动时需保持一致。

## Voice & Content Strategy

按钮说清结果，如「创建」「移入回收站」「附加到草稿」。文档、HTML 和工作簿的选区由用户主动附加，仍需用户发送。白板备注另行保存。区分未保存、正在保存、等待确认和确定失败。连接中断或结果未知时，保留现有输入并按原业务流程核对结果。

## Components

| 归属 | 接入方式 |
| --- | --- |
| [基础控件](apps/web/src/ui/base/index.ts) | 使用公开组件和语义属性。主操作传 `variant="primary"`，让控件处理悬停、按下、焦点、忙碌和禁用。 |
| [工作台](apps/web/src/surfaces/workbench/workbench.css) | 业务样式管理布局和入口组合，按用途读取公共变量。避免在容器中给所有按钮统一换底色。 |
| [共享顶栏](apps/web/src/ui/base/WorkHeader/WorkHeader.css) | 作品使用相同的标题和操作区域。版本号、保存结果由各业务提供。 |
| [选区输入](apps/web/src/ui/base/WorkNoteComposer/WorkNoteComposer.tsx) | 引用内容时用 `showSubmitLabel` 显示提交动作。白板回复保留图标入口。 |
| [画布与对象](apps/web/src/ui/domain) | 界面工具使用语义变量，纸面、图形、标签、协作身份色及作品内容保持各自的数据含义。 |

组件名末尾的 `-light`、`-dark` 用于文档中关联颜色组。运行时同一控件消费同一角色。单独使用基础库时，由调用方提供主题变量和公共关键帧。只引入组件样式不会自动加载应用皮肤。

## Do's and Don'ts

- 修改设计值时，先确定它属于皮肤、共享尺寸、组件状态还是用户作品。新增共享角色应能指出实际使用位置。
- 新皮肤要检查普通、悬停、按下、选中、键盘焦点、禁用、忙碌、失败与重试。特别检查选区框、文档内部工具菜单、独立弹层、表格原生控件和深浅纸面。
- 不把内容色、SVG 填色、文档纸张与用户数据强制套成界面色。不要为了统一数值改变存储、导出、权限或交互顺序。
- 在插件目录执行 `npx @google/design.md lint DESIGN.md` 检查格式。再按 [项目验证说明](README.md#基础控件) 检查受影响入口。格式检查不能验证浏览器里的 CSS 继承。
