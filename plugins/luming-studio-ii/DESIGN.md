---
version: alpha
name: Luming Studio II
description: 以 Miro 桌面版为参照的 Studio II 工作台、画布和聚焦编辑界面规范。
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
    backdrop: "#00000066"
    document-desk: "#FFFFFF"
    board-solid: "#AE5C07"
    board-ink: "#9D5308"
    board-soft: "#FFF0D9"
    html-solid: "#6748C7"
    html-ink: "#6140BD"
    html-soft: "#F0EBFF"
    workbook-solid: "#137747"
    workbook-ink: "#116B42"
    workbook-soft: "#DDF7E9"
    document-solid: "#2565CF"
    document-ink: "#205BBE"
    document-soft: "#E7F0FF"
    workbook-primary: "#3859FF"
    workbook-primary-text: "#FFFFFF"
    workbook-primary-hover: "#314CD9"
    workbook-tool-selected: "#E5EBFF"
    workbook-tool-selected-hover: "#D9E1FF"
    border: "#E7E7E5"
    control-border: "#868680"
    grid: "#EAEAEA"
    focus: "#2B4DF8"
    shadow: "#2224281F"
    ambient-shadow: "#2224280A"
    board-canvas: "#F2F2F2"
    shape-outline: "#95958F"
    canvas-grid: "#20212421"
    canvas-rule: "#C2C4CB"
    folder-clay: "#C88644"
    folder-sage: "#608E73"
    folder-taupe: "#838787"
    workbook-tool-selected-mark: "#2449CE"
    ink: "#2A2923"
    ink-text: "#FFFFFF"
    ink-hover: "#42413A"
    ink-pressed: "#191812"
    link: "#2546CF"
    selection: "#3859FF"
    selection-soft: "#E5EBFF"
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
    backdrop: "#00000088"
    document-desk: "#141412"
    board-solid: "#A35607"
    board-ink: "#FFC485"
    board-soft: "#453322"
    html-solid: "#7052C0"
    html-ink: "#C7B8FF"
    html-soft: "#38324D"
    workbook-solid: "#11754C"
    workbook-ink: "#83DBAC"
    workbook-soft: "#203D33"
    document-solid: "#275FBE"
    document-ink: "#9FC5FF"
    document-soft: "#28384E"
    workbook-primary: "#97A8FE"
    workbook-primary-text: "#131A38"
    workbook-primary-hover: "#B1BDFD"
    workbook-tool-selected: "#334274"
    workbook-tool-selected-hover: "#3B4E85"
    border: "#424240"
    control-border: "#919397"
    grid: "#424240"
    focus: "#7A90FE"
    shadow: "#00000055"
    ambient-shadow: "#00000033"
    board-canvas: "#1F1F1D"
    shape-outline: "#00000000"
    canvas-grid: "#FFFFFF29"
    canvas-rule: "#666970"
    folder-clay: "#E4A468"
    folder-sage: "#94C2AC"
    folder-taupe: "#A6AAA9"
    workbook-tool-selected-mark: "#B7C5FF"
    ink: "#F1F1EF"
    ink-text: "#191812"
    ink-hover: "#E1E2DD"
    ink-pressed: "#D1D2CD"
    link: "#A7B6FF"
    selection: "#97A8FE"
    selection-soft: "#334274"
  work-type-on-solid: "#FFFFFF"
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
  text-page:
    fontFamily: "'Noto Sans', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
    fontSize: 32px
    fontWeight: 600
  text-display:
    fontFamily: "'Songti SC', 'Noto Serif CJK SC', SimSun, serif"
    fontSize: 44px
    fontWeight: 400
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-6: 24px
  space-8: 32px
  control-height: 36px
  icon-size: 18px
  toolbar-height: 48px
  tool-size: 40px
  touch-target: 44px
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
  canvas-settle:
    duration: 0ms
    delay: 100ms
    timingFunction: linear
  large-zoom-settle:
    duration: 0ms
    delay: 200ms
    timingFunction: linear
  large-zoom-settle-limit:
    duration: 0ms
    delay: 320ms
    timingFunction: linear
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
    rounded: "{rounded.item}"
  work-header-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    height: "{spacing.toolbar-height}"
  board-header-compact-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.item}"
    height: "{spacing.tool-size}"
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
    rounded: "{rounded.item}"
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
    rounded: "{rounded.item}"
  work-header-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    height: "{spacing.toolbar-height}"
  board-header-compact-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.item}"
    height: "{spacing.tool-size}"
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
    rounded: "{rounded.item}"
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
  create-light:
    backgroundColor: "{colors.light.ink}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
  create-hover-light:
    backgroundColor: "{colors.light.ink-hover}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
  create-pressed-light:
    backgroundColor: "{colors.light.ink-pressed}"
    textColor: "{colors.light.ink-text}"
    rounded: "{rounded.item}"
  board-light:
    backgroundColor: "{colors.light.board-canvas}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.panel}"
  home-light:
    backgroundColor: "{colors.light.canvas}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-display}"
  home-section-light:
    backgroundColor: "{colors.light.soft}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-section}"
  catalog-light:
    backgroundColor: "{colors.light.canvas}"
    textColor: "{colors.light.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-page}"
  link-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.link}"
    rounded: "{rounded.control}"
  tool-selected-light:
    backgroundColor: "{colors.light.selected}"
    textColor: "{colors.light.selected-text}"
    rounded: "{rounded.item}"
  selection-light:
    backgroundColor: "{colors.light.selection-soft}"
    textColor: "{colors.light.selected-text}"
    rounded: "{rounded.control}"
  create-dark:
    backgroundColor: "{colors.dark.ink}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
  create-hover-dark:
    backgroundColor: "{colors.dark.ink-hover}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
  create-pressed-dark:
    backgroundColor: "{colors.dark.ink-pressed}"
    textColor: "{colors.dark.ink-text}"
    rounded: "{rounded.item}"
  board-dark:
    backgroundColor: "{colors.dark.board-canvas}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.panel}"
  home-dark:
    backgroundColor: "{colors.dark.canvas}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-display}"
  home-section-dark:
    backgroundColor: "{colors.dark.soft}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-section}"
  catalog-dark:
    backgroundColor: "{colors.dark.canvas}"
    textColor: "{colors.dark.text}"
    rounded: "{rounded.pane}"
    typography: "{typography.text-page}"
  link-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.link}"
    rounded: "{rounded.control}"
  tool-selected-dark:
    backgroundColor: "{colors.dark.selected}"
    textColor: "{colors.dark.selected-text}"
    rounded: "{rounded.item}"
  selection-dark:
    backgroundColor: "{colors.dark.selection-soft}"
    textColor: "{colors.dark.selected-text}"
    rounded: "{rounded.control}"
  divider-light:
    backgroundColor: "{colors.light.border}"
  field-stroke-light:
    backgroundColor: "{colors.light.control-border}"
  cell-rule-light:
    backgroundColor: "{colors.light.grid}"
  focus-ring-light:
    backgroundColor: "{colors.light.focus}"
  panel-shadow-light:
    backgroundColor: "{colors.light.shadow}"
  grid-mark-light:
    backgroundColor: "{colors.light.canvas-grid}"
  page-rule-light:
    backgroundColor: "{colors.light.canvas-rule}"
  shape-outline-light:
    backgroundColor: "{colors.light.shape-outline}"
  folder-icon-clay-light:
    backgroundColor: "{colors.light.folder-clay}"
  folder-icon-sage-light:
    backgroundColor: "{colors.light.folder-sage}"
  folder-icon-taupe-light:
    backgroundColor: "{colors.light.folder-taupe}"
  workbook-active-marker-light:
    backgroundColor: "{colors.light.workbook-tool-selected-mark}"
  selection-handle-light:
    backgroundColor: "{colors.light.selection}"
  html-header-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    height: "{spacing.toolbar-height}"
  board-toolbar-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.text}"
    width: "{spacing.toolbar-height}"
    rounded: "{rounded.panel}"
  catalog-nav-light:
    backgroundColor: "{colors.light.chrome}"
    textColor: "{colors.light.text}"
    width: "{spacing.sidebar}"
  catalog-row-light:
    height: "{spacing.row}"
    typography: "{typography.text-md}"
  tool-light:
    size: "{spacing.tool-size}"
    rounded: "{rounded.item}"
  divider-dark:
    backgroundColor: "{colors.dark.border}"
  field-stroke-dark:
    backgroundColor: "{colors.dark.control-border}"
  cell-rule-dark:
    backgroundColor: "{colors.dark.grid}"
  focus-ring-dark:
    backgroundColor: "{colors.dark.focus}"
  panel-shadow-dark:
    backgroundColor: "{colors.dark.shadow}"
  grid-mark-dark:
    backgroundColor: "{colors.dark.canvas-grid}"
  page-rule-dark:
    backgroundColor: "{colors.dark.canvas-rule}"
  shape-outline-dark:
    backgroundColor: "{colors.dark.shape-outline}"
  folder-icon-clay-dark:
    backgroundColor: "{colors.dark.folder-clay}"
  folder-icon-sage-dark:
    backgroundColor: "{colors.dark.folder-sage}"
  folder-icon-taupe-dark:
    backgroundColor: "{colors.dark.folder-taupe}"
  workbook-active-marker-dark:
    backgroundColor: "{colors.dark.workbook-tool-selected-mark}"
  selection-handle-dark:
    backgroundColor: "{colors.dark.selection}"
  html-header-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    height: "{spacing.toolbar-height}"
  board-toolbar-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.text}"
    width: "{spacing.toolbar-height}"
    rounded: "{rounded.panel}"
  catalog-nav-dark:
    backgroundColor: "{colors.dark.chrome}"
    textColor: "{colors.dark.text}"
    width: "{spacing.sidebar}"
  catalog-row-dark:
    height: "{spacing.row}"
    typography: "{typography.text-md}"
  tool-dark:
    size: "{spacing.tool-size}"
    rounded: "{rounded.item}"
  ambient-halo-light:
    backgroundColor: "{colors.light.ambient-shadow}"
  ambient-halo-dark:
    backgroundColor: "{colors.dark.ambient-shadow}"
---

# Luming Studio II

## Overview

Studio II 在 Codex 对话面板和 Web 中共用作品库、白板、文档、工作簿与 HTML 页面。工作台让人找回作品，画布把工具留在边缘，聚焦编辑器给正文和数据留出稳定位置。标题、返回、保存、历史和分享保持可识别。Codex 导航、对话、标签和窗口控件由宿主提供。

按 [Google DESIGN.md](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md) 的 alpha 格式维护。YAML 是界面取值依据，正文解释适用条件。设计参照为 Windows Miro 0.11.215 客户端中看到的首页、浏览、画板、文档、表格与 HTML 嵌入。相同控件对齐布局、命中区与状态。遇到数据含义、宿主能力、键盘路径不同的操作，保留 Studio 语义。暗色与窄窗按相同层次适配。

## Colors

用 [Miro 色板 12.9.2](https://www.npmjs.com/package/@mirohq/design-tokens/v/12.9.2) 和 [组件主题 2.6.1](https://www.npmjs.com/package/@mirohq/design-system-themes/v/2.6.1) 校准截图中的浅色面、文字和主操作。工作台主区使用 canvas，导航和顶栏用 chrome，弹出层用 surface，分组底用 soft。画布单独使用 board-canvas。首页新建和目录的主创建按钮用 ink。蓝色 accent 用于分享、提交和明确动作，focus 描绘键盘位置，selection 标记可操作的选区。当前导航与已按下工具用 selected 中性面和 selected-text，悬停用 hover，避免悬停遮住已选。正文链接用 link。色彩相同的角色仍按用途读取。成功、警告、危险反馈同时给出文字或图标。

文档、表格工作簿、HTML、白板分别用蓝、绿、紫、橙的小图标和预览标识。颜色取 [类型映射](apps/web/src/app/work-type-colors.css)。已存的便签、画笔、表头、单元格、纸面、参与者和导出物的颜色属于作品。检查 [白板表头对比度](apps/web/src/ui/domain/objects/table/table-paint.ts) 和浅深纸面内嵌工具。独立文档两种主题均保留白纸，HTML 沙箱由作品着色。深色下按亮色的功能分组保持对比。Web 和面板沿用各自的明暗偏好及跟随信号。

明暗偏好从工作台外层切换，作品库导航和回收站读写同一份偏好。白板、文档、工作簿、HTML 的作品顶栏不放主题按钮，访客画板也继承外层主题。已打开的画布响应跟随信号时保留缩放、选区和编辑内容。固定底色纸面使用由 light、dark 派生的 `--studio-ui-paper-*` 角色，避免打包后根元素的主题色覆盖纸面文字。

白板中默认灰色填充、透明描边的实心图形在浅色画布上使用 shape-outline 辅助辨认轮廓，暗色保留原有明暗分隔。此辅助色仅用于画布显示。不要将它写入对象样式，也不要覆盖作者指定的其他填色、轮廓或空心形状。

## Typography

普通控件使用 14 px，时间和辅助说明用 12 或 13 px。常规作品标题 16 px，窄窗 13 px。分组标题 20 px，作品库页标题 32 px，首页欢迎语居中使用 44 px 宋体，短窗优先保留操作。正文和界面分开排版。文档的普通正文宜为 16 px，标题以 28、22 和 18 px 拉开层次，保留作者显式设置。系统优先匹配本机可用字体，离线运行不请求远端字体。键盘提示与辅助信息必须清晰可读。

## Layout

- 桌面工作台左侧为 64 px 图标栏和 260 px 空间栏。图标栏依次提供首页、已固定、全部作品，回收站和主题在底部。中等窗口缩至 52 px 图标栏和 200 至 244 px 空间栏。宽度不超过 690 px 时图标横排，目录可收起。桌面目录和作品区独立滚动。切到窄窗后隐藏两栏各自的自绘滚动条，保留页面滚动和目录内部浏览。
- 空间栏顶部显示产品名和新建按钮。「搜索空间」只查空间名，结果不完整时保留继续加载入口。项目用 32 px 彩色首字标识，文件夹用线框图标，作品用类型图标。选择项目后在同一栏显示「所有空间」返回按钮、项目名、空间目录和项目直属作品。选中目录的下级通过缩进与细线区分。展开箭头只改变展开状态，点名称进入目录。返回时焦点还给原项目。「未归入项目」一层展开，直接列出普通文件夹和作品，保留目录管理与移动能力。
- 首页用横向新建区和最近列表。四种入口用约 160 × 100 px 的示意图和下方文字，作品封面用真实预览。浏览页集中显示标题、搜索、筛选和视图切换。桌面列表基本行高 64 px，有标签且宽度足够时设置独立标签列。四类卡片共用 16∶10 的预览内框，外侧留 12 px，小窗压为 8 px。图像保持比例，截取正文的文档封面和工作表样本使用同一纸面区域。封面下的标题和位置可换行，修改时间单独一行。标签与标题左对齐，默认最多两个，超出显示「+N」。首页已有作品且宽度不超过 690 px 或高度不超过 620 px 时，收紧创建区。空库保留四类创建示意图。
- 目录、列表和卡片共用目录顺序。文件夹、置顶作品、普通作品分组后按名称自然升序，数字按数值比较。同名按最近修改优先，再按稳定标识。未知时间保留未知。完整目录排序后分页。「最近作品」沿用独立排序。进入全部作品、首页和已固定时清掉旧空间内的查询条件。回到当前会话内刚打开作品的上一级时，恢复浏览位置、展开状态和查询范围。
- 「搜索作品」在右侧内容区。进入项目根时检索整个项目。进入实际子文件夹后默认只查本层，范围菜单可选择包含下级目录、整个项目或全部作品。跨目录结果显示已知位置。标题、作品类型、项目标签取交集，多标签可选全部匹配、任一匹配，「无标签」与具体标签互斥。点作品标签和勾选菜单标签均可增删条件。树保持稳定，蓝点只表示已应用类型或标签。跨项目清除原项目标签，同一项目内切目录保留筛选条件。只有查询完成且没有下一页时才显示准确数量。清除全部条件后恢复当前目录。
- 逐字搜索时合并 180 毫秒内的连续输入。按 Enter 确认尚未发送的查询或直接粘贴时立即搜索。输入法组字期间将 Enter 和 Esc 留给输入法。重复确认不重复查询。
- 在卡片、列表或目录中，用鼠标主键按下文档时可以提前加载编辑器代码。工作簿仅在下一帧仍按住原按钮且指针没有移开时提前加载。确认点击后才读取作品并进入编辑器。悬停、右键和触屏滚动不触发预加载。
- 在已固定和全部作品之间扩大搜索时，条件摘要随范围变化。返回原搜索后，同名作品仍能按项目和文件夹区分。菜单触发项移出窗口时，关闭无法定位的菜单并归还焦点，屏外菜单项不能接收确认键。
- 回收站区分移除一层与整组回收，全选加载项与清空所有项分别说明范围。永久删除前按实际删除范围展示所选作品和目录批次中的名称、类型与相对路径。清空单独回收的作品不会移除批次，提示也仅描述所选范围。搜索框组词期间不得清空已确认的关键词。
- 白板编辑区铺满可用空间。左上返回、标题和保存，右上协作、历史与分享，左侧竖向创作工具，下方独立撤销和重做，右下缩放。浮层距边 8 px，主工具栏宽 48 px，工具命中区 40 px，间隙 4 px。选中对象后浮条贴近对象，避开标题、手柄、端口和工具。右侧展开形状和画笔，缩放菜单向上，边缘自动翻转。备注列表在桌面停靠右侧，宽 340 px、右侧 8 px、顶部 64 px、底部预留 80 px，针点讨论仍靠近对象。基础线格 20 px，缩小后按四倍调整视觉密度，吸附坐标不变。窄短窗可改横排、收起次要操作。保留数字快捷键、临时平移、滚轮锚点、触控、跟随以及只读观看的差异。
- 文档和工作簿使用一体化工具栏。桌面左边依次为返回、类型图标、标题和保存状态，中间为常用编辑操作，右侧为历史、选区和低强调「分享」。分享使用图标和文字，透明底，左边有细分隔线，白板的分享与其同样处理。宽窗栏高 48 px。文档在 900 px 及以下使用双行，工作簿在 850 px 及以下分开标题和编辑工具。窄窗先保留可操作的按钮，再省略长标题。历史版用「历史版 · 只读」提示，当前版本号只在版本历史中查看。普通工具栏和导出说明不显示内部版号，历史导出说明来源。HTML 正在查看较旧版本时，下载前也需说明版本来源。
- 文档正文有效行宽约 800 px，目录可折叠。编辑和引用状态保持段落排版。首次进入正文或插入新段落时，只有用户没有另选目标才将焦点交给正文。结构删除后的撤销与重做以原块为目标，不得改写相邻块。单个「插入」菜单按正文与三级标题、表格与插图、截图、来源引用、实施任务分组。保留就地选区工具与引用来源。
- 工作簿以核对和小幅修改为主。首次使用数据验证时，范围与名称框一致。查找和替换面板中的按键只作用于面板。筛选主菜单、颜色子菜单和操作按钮共用文字、链接和主操作颜色。撤销、重做、排序筛选、换行、数据验证、查找、更多和图表始终可达。可用宽度达到 960 px 时，撤销重做后显示粗体、填充色、水平对齐。更窄时三项归入「更多」。货币、增减小数位和其他低频格式始终放在「更多」。名称框、公式栏、表签、统计与缩放保持可见。单元格原值与格式分开，切表与离开前保留草稿保护。
- 工作簿引擎的「查找」「替换」文本框与 TextField 使用相同的 surface、control-border、control-height 和 control-radius。高 36 px，圆角 8 px，四边 1 px 实线，去掉原生内凹边框。悬停加深描边，聚焦使用 2 px 外轮廓，间隔 2 px。窄窗换行，焦点按查找、替换顺序移动。文档链接浮层与格式工具条间隔 4 px。链接框继承浮层的主题，文字和光标用 text，占位文字用 muted，去除原生内阴影。
- 独立 HTML 使用与文档和工作簿相同的 WorkHeader，网页占满顶栏下方的可用宽度。桌面栏高 48 px，900 px 及以下分两行。左侧显示返回、紫色页面图标、可直接编辑的名称和保存状态。中央为预览尺寸、缩小、当前百分比、放大，点百分比恢复适合窗口。右侧依次为版本历史、备注、分享。标题按 Enter 或失焦保存，按 Esc 取消，历史版只读。预览尺寸、操作浮层与选区不重载网页。发现「有新版本」后点「查看新版」才切换运行内容。选区动作与页面自身点击分离，键盘也不能进入底层网页。布局改变后重新定位选中元素，无法核实时保留草稿并提示重选。收起草稿不能压住新版提醒。白板内展开文档可以回画布，独立作品按原路径返回。
- 以容器可用尺寸适配。复查 1440、720、390、320 px 宽以及 420 × 345 px 短窗。720 宽的作品库首屏能看四张卡，320 单列，操作菜单和焦点保持可达。触控主要目标使用 touch-target，宽高至少 44 px。窄窗工具条优先避开当前输入行、点击位置和手柄，必要时让工具横向滚动。缩放条不能挡住便签输入。无字的连线不留标签底色。

白板的「更多工具」面板内，插入和上传动作共用左对齐的图标列与文字列。横向选区条中的分隔线竖放，竖排画笔面板中的分隔线横放。触发区覆盖整行，鼠标悬停与键盘焦点独立呈现。工具可用性由作品能力和权限决定。

### Shape labels

图形缩小时按屏幕上可用的宽高决定是否显示文字。宽度至少 24 px、高度至少 12 px 时，概览中的小字按 8 至 10 px 呈现，长标签在图形内换行并省略溢出部分。更小的图形保留轮廓。标签缩短或隐藏时，指针悬停可查看文字。恢复正常比例或编辑时使用作品原有字号，缩放不得改动正文、字体设置、连线端点或版次。

### Shared editing

选择留在本机。姓名光标表示指针所在位置，编辑框随真实编辑目标转移。移出画布应收起指针，仍在输入的对象保留编辑者姓名。展开文档后，在标题附近显示其他编辑者。名字靠近右边时向左避让。Agent 活动范围与操作阶段单独显示，参与者仍可编辑。对方结束工作区不会改变已经提交的正文。跟随结束时，完全离开视野的旧选区不能直接响应删除键。

有本机修改、正在保存、结果未知和冲突时，不能将眼前的正文标为「已保存」。共享版和本机稿分别标明来源，优先展示用户能读懂的内容。访客变为仅查看时展示已确认的共享内容，在仍有权查看的前提下允许核对本人的未发草稿。正文回执和本机草稿存储状态分别说明。

在窄于或等于 740 px、或高度不超过 480 px 的窗口中，点私人建议先进入仅自己可见的预览，确认后才改共享白板。核对期间内容变化时须重新预览。备注未提交时原对象移动，允许核对同一对象的新位置并保留输入。不能自动换到另一件作品。

## Elevation & Depth

列表、目录和正文依靠间距、浅底和细线区分。创作栏、选区和菜单使用共享轻阴影，靠近触发点，检查四角避让和末项可滚动。对话框使用 backdrop，打开时处理焦点，退出时返回触发位置。画布浮条之间的空白仍接受平移和选择。历史版常驻只读提示和「返回最新版」。

## Shapes

控件圆角 8 px，导航、工具和卡片预览 12 px，独立面板和菜单 16 px，工作台内容容器 24 px。圆形手柄、连接点、色样按操作含义区分。对齐网格的表格选区保留直角。

## Motion & Micro-interaction

单一时间来源是上方 `motion`。生成时 state-change、tool-appear、surface-enter、dialog-enter、save-confirm、busy-spin 分别对应 `--studio-ui-motion-` 后的 state、tool、enter、dialog、confirm、busy。view 和 notice 同名。出入场时长与曲线相同的组件复用一个参数，起止值放在 [共享关键帧](apps/web/src/ui/theme/tokens.css)。动效先服务于定位，再提供反馈。

| 触发与作用范围 | 运动与时间 | 中断、焦点与验收 |
| --- | --- | --- |
| 鼠标移入、移出或按下按钮 | state-change，100 ms ease-out，背景、描边或阴影渐变 | 移出即反向。选中、焦点框与按键响应立即切换。 |
| 选中、改选图形或靠近连接点 | tool-appear，120 ms，浮条只渐显阴影，端口调整尺度 | 选框、端口位置、拖拽、缩放和输入光标与指针同步。重新定位不重复播放入场。 |
| 鼠标移动已有对象 | 指针离开按下位置 2 个屏幕像素开始本地预览，直接跟手，不加缓动。5 像素起才吸附和广播移动。 | 松手位移不足 5 像素按点选处理，清除临时位移，不写入作品。Esc 取消。触控、笔和 Alt 拖动复制仍用原阈值。 |
| 协作拖动、缩放对象与旋转 | 使用同一帧的视口换算指针和临时几何。图形、选框、命中区、连接点与临时连线都随显示位置更新。 | 预览不写入作品。松手早于下一帧时仍报告最终位置，保存状态以正式回执为准。同一对象的移动被对方提交打断时，说明原因并允许再次拖动。 |
| 大白板平移与缩放 | 画布对象层有至少 256 个直接子元素时，按下开始平移时预备图层。平移和常规缩放在手势期间复用一个暂停的动画，逐帧同步当前视口。 | 保持指针与网格对齐，不插值、不加惯性。不支持时直接更新变换。普通视口更新和单独平移按 canvas-settle 等待 100 毫秒。 |
| 大白板连续缩放 | 从最后一次视口更新起，根据最近更新间隔调整等待时间，范围为 large-zoom-settle 到 large-zoom-settle-limit（200 至 320 毫秒）。到期再用一帧确认没有待处理输入，新的缩放或平移优先。 | 这三项 delay 只用于判断操作是否结束。视口、命中和协作预览即时响应。结束后销毁临时动画，细节重绘允许被新操作打断。轮廓未变的非活动文档和待办不重排隐藏标题。 |
| 缩放后立即平移 | 平移接续尚未停稳的缩放时，画面立即跟随指针，细节布局在连续操作结束后更新一次。离开预渲染范围的缓存内容沿用原布局，回到范围内时按当前比例显示。 | 不改变选区、命中位置、编辑状态或保存确认。SVG 预览分批呈现，更新过程中保留可用的旧图。 |
| 一起拖动多件图形或分区 | 已绘制内容全部同步移动且可见范围不变时，统一平移对象层。网格、界面与相机保持不动。 | 仍按画板坐标逐项提交。存在未移动的内容、其他对象类型或待确认操作时，逐项更新预览。 |
| 从按钮或指针打开菜单 | surface-enter，300 ms，cubic-bezier(0.19, 1, 0.22, 1)。保持不透明，缩放从 0.96 到 1 | 以靠触发器的边或指针为原点。上翻靠底边，左翻靠右边。按最终尺寸排版。关闭立即移除，不能遮挡新面板。 |
| 打开气泡、历史面板或备注 | 底板和箭头从首帧就不透明。带箭头的气泡和白板备注用 surface-enter 单独渐显外沿阴影，历史内容用 view 在 160 ms 内从上方 3 px 平移到位。 | 用独立的 translate 平移历史内容，不逐帧重新布局。关闭立即卸载和还焦。位置、焦点和内容刷新不能重新播放入场，滚动不能改变透明度。 |
| 模态确认 | dialog-enter，250 ms ease-out。面板透明度 0 到 1，中心缩放 0.8 到 1，遮罩只淡入。关闭反向。 | 打开立即确立焦点范围。取消立即归还焦点。关闭时已卸载的内容不保留副本等动画。 |
| 最近作品、目录、卡片与列表切换 | view，160 ms，沿用菜单曲线，仅内容区从 0.96 过渡到 1。 | 侧栏固定。滚动、筛选、分页、保存回执和异步刷新不得让整页闪烁。连续切换以最后一次为准。 |
| 短通知和保存成功 | notice，300 ms，从右侧自身宽度再加 24 px 滑入并渐显。save-confirm，收到成功回执才淡入 120 ms。 | 通知不抢焦点，关闭立即生效。宽度不超过 690 px 或高度不超过 600 px 时为通知留出布局空间，不覆盖画布底栏。等待、未知、失败分别提示。 |
| 首次打开、工作台读列表及面板启动 | 立即提供可访问的状态。等待超过 120 ms 才用 loading-hint 在 120 ms 内显出提示，busy-spin 每圈 800 ms 匀速。 | 只对提示做缓动，内容就绪立即显示。减少动态效果时停用旋转和渐显。编辑器代码和作品读取并行，等待中保留返回入口，失败直接显示错误。 |
| 临时笔迹 | 荧光笔保留 3 秒后用 450 ms 淡出。 | 不进入持久化。 |

仅在 `prefers-reduced-motion: no-preference` 下启用非必要动画。减少动态效果时直接呈现稳定终态，状态文字、焦点、选区与取消仍可用。关闭时业务先结束，焦点和底层命中立即恢复。有可保留的视觉层时才播放离场，移除、切作品和替换内容时允许立即消失。不能用定时器延迟数据、键盘或保存。检查打开一半时按 Esc、快速重开、连续切换和减少动态效果。

本机 Miro 的工作台、画布和聚焦界面用于核对触发方式、停靠边和终态。参数参考 Miro 公开的 [浮层样式 3.2.47](https://www.npmjs.com/package/@mirohq/design-system-styles/v/3.2.47)、[菜单 5.4.74](https://www.npmjs.com/package/@mirohq/design-system-dropdown-menu/v/5.4.74)、[气泡 6.3.70](https://www.npmjs.com/package/@mirohq/design-system-popover/v/6.3.70)、[对话框 0.2.21](https://www.npmjs.com/package/@mirohq/design-system-dialog/v/0.2.21) 和 [通知 0.2.26](https://www.npmjs.com/package/@mirohq/design-system-toast/v/0.2.26)。这些源码可验证组件默认值，无法证明桌面客户端逐项使用了相同版本。白板在亮色图形上开深色浮层时，整层淡入会造成底图透出、文字降对比度，快速开关还会反复从零透明度开始。因此菜单和面板采用不透明表面，保留触发方向和局部缓动。按钮、选区、视图、保存、等待和笔迹时序是 Studio 的适配值。

## Voice & Content Strategy

按钮描述结果。保存回执确认后才显示「已保存」，勾号与文字共用 success。保存中用 muted，未保存或待确认用 warning，已确认失败用 danger，状态变化不清空输入。白板的本机与局域网分享、成员权限和私人建议按实际能力显示。其他作品的「分享」导出当前查看的版次。文档任务的「前置任务」与「关联设计依据」分别控制顺序与资料。

四类作品共用「备注」按钮，白板还保留列表和快捷键 9。进入选取时点亮按钮，在内容区底部居中显示「点击或拖动选择……，按 Esc 退出。」工作簿另提示 Ctrl 或 ⌘ 追加选区。提示避开表签与缩放控件，不拦截指针。再次点击或按 Esc 退出选取。输入条打开后，一次 Esc 收起并退出选取，焦点交回触发按钮或原编辑区域。当前作品与选区仍有效时，再点「备注」可恢复未提交的文字。主动取消或提交成功后清空。输入法组词与等待回执期间避免误关。选中目标后收起提示，保留选区高亮。白板拖框在松手后保留范围和命中数量，跟随缩放、平移，结束编辑后清除。

新备注输入条紧靠点击或拖动松手位置，空间不足就翻转或向内避让。单行高 44 px、圆角 22 px，长输入自动增高。右侧只显示 32 px 向上箭头。白板保留图钉，按权限在输入条下单独显示「请求房主附加到 Codex」。文档、工作簿和 HTML 显示「输入修改要求…」，箭头的悬停提示和读屏名称为「附加到草稿」。只填入当前对话，由用户决定发送。没有宿主能力时保留输入并解释原因。

## Components

沿用 [基础控件](apps/web/src/ui/base/index.ts)、[共享顶栏](apps/web/src/ui/base/WorkHeader/WorkHeader.css) 和 [选区输入](apps/web/src/ui/base/WorkNoteComposer/WorkNoteComposer.tsx)。组件接收语义，业务负责位置和可用性。末尾的 light 和 dark 表示明暗模式。规则线、描边、手柄和阴影以独立色块记录着色值。分享气泡的尖角指向触发按钮，滚动只影响内容。导出格式用整行下载项，图标靠左，名称和说明居中部左对齐，扩展名靠右。只在悬停时提亮行底，键盘焦点保留外框。菜单分组用细线，当前项勾选，键盘焦点用 2 px 外框。鼠标离开后选中态仍在。弹层在文档根继承主题。控制图标、文本、悬停、按下、当前、禁用、只读、加载、空状态、失败和重试均需覆盖。

## Do's and Don'ts

- 先确定改动是界面还是作品。沿用 [应用入口](apps/web/src/app/app.css) 和 [主题变量](apps/web/src/ui/theme/tokens.css)。每种入口都要检查普通控件、独立浮层、表格、文档内部和选区状态。
- 只为真实能力绘制入口。保留本地项目、导入、版本、明确的共享范围和数据含义。不要加入 Miro 账号、云邀请、商城或第二个 AI 输入框。
- 在插件目录用 `pnpm exec designmd spec` 查询安装版本的格式，执行 `pnpm exec designmd lint DESIGN.md` 检查结构。修改 YAML 后运行 `pnpm design:sync` 更新 [生成的 CSS](apps/web/src/ui/theme/design.css)，用 `pnpm check:design` 核对两者。按 [基础控件检查](README.md#基础控件) 验证实际界面。
