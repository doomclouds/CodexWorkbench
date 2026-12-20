# 鹿鸣 · Luming Studio II

面向共享白板、架构图解和 Agent 协作的 CodexWorkbench 插件。插件 ID 为 `luming-studio-ii`。白板、独立 HTML 页面、文档和表格工作簿共用 Web 与 Codex 对话面板的工作台。白板支持访客、视口跟随、共享计时和私人建议。

## 1.1.4 草稿恢复与协作编辑

- 白板切换为只读后仍可核对本机草稿。放弃草稿后，恢复编辑权限不会再自动提交这份内容。
- 跟随协作者时，指针标签与画布实际命中的对象一致。窄窗撤回私人建议前可以预览结果，白板更新后可重新核对冲突。
- HTML 页面复用元素或选区内容发生变化时，保留备注文字并提示重新选择。切换版本和附加备注互相等待。
- 文档重做删除后清除已删除段落的编辑状态，改进 Markdown 标题定位。工作簿修正万元和亿元显示时的舍入进位。
- 跨目录搜索会更新作品所在路径。滚动关闭作品菜单时保留列表位置，永久删除前可以核对目录批次包含的作品。

## 1.1.3 白板绘图

- 在白板上画流程图、架构图、UML 或思维导图时，Agent 默认用 Diagram Design 生成可编辑的静态浅色 SVG。指定主题时按要求绘制。
- 明确要求逐个拖动节点或手动改线时，Agent 使用原生形状和连线。局部修改已有作品时保留原有对象和绑定关系。
- Diagram Design 不可用时，Agent 会说明原因并使用内置 SVG 规则。如果指定必须使用 Diagram Design，或绘制失败且修正后仍未通过检查，Agent 会停止写入并说明原因。

## 1.1.2 白板缩放与面板同步

- 大白板连续缩放时，视口跟随滚轮移动，停稳后再更新细节。短暂停顿后继续滚动或接着平移，减少中途重复渲染。
- 缩放结束时，复用仍处于隐藏状态的形状标题和文档、待办轮廓，按需处理 SVG 预览，减少一次更新的工作量。
- 修复同一帧内反向滚动恰好抵消时，可能遗漏缩放结束通知的问题。
- 修复 MCP 和后台进程时钟略有偏差时，新面板偶尔无法同步白板视口与选区的问题。

## 1.1.1 性能改进

- 大白板分批显示 SVG 预览。放大局部时，屏外文档和待办保留原有布局，回到视野附近时再按当前比例显示。连续缩放后立即平移，细节布局会在操作停稳后更新。
- 浏览项目和目录时减少重复读取。输入搜索词后按 Enter 或直接粘贴时立即查询，连续打字时仍会合并请求。
- 用鼠标打开文档或工作簿时提前加载编辑器代码，确认点击后读取作品内容。工作簿切换单元格时，选区统计独立更新。导出大型 Excel 文件期间仍可读取其他作品。
- 减少白板协作预览、批量移动和 MCP 分页读取中的重复计算。

## 1.1.0 操作变化

- 在工作台统一切换明暗主题。白板保留悬浮工具，文档、工作簿和 HTML 将标题和常用工具合为一栏，右侧依次是历史、备注与分享。
- 四类作品都从「备注」开始选取。点按或拖选后，输入条出现在落点旁。白板框选保留范围和对象数。按一次 Esc 收起，原目标仍有效时再次点「备注」可以继续填写。取消会清空输入。白板按原权限发布讨论或请求房主附加，另外三类作品把选区和指令放入当前对话草稿。
- 文档通过「插入」菜单添加内容。工作簿在 960 px 及以上直接显示粗体、填充色、水平对齐，窄窗从「更多」打开。货币和增减小数位在「更多」内。
- 四类作品卡片的封面区域一致。标签位于修改时间下方，列表宽度足够时另列标签。导航切换作品范围，筛选菜单选择类型和项目标签。

## 项目结构

```text
luming-studio-ii/
├── plugin.json
├── mcp.json
├── package.json
├── assets/
├── runtime/
├── skills/luming-studio-ii/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   ├── pages/{workbench,whiteboard,html-page,recycle-bin}/
│   │   │   ├── surfaces/{workbench,whiteboard-editor,html-page,workbook,recycle-bin}/
│   │   │   ├── ui/
│   │   │   │   ├── base/
│   │   │   │   └── domain/canvas/
│   │   │   │       ├── viewport/
│   │   │   │       ├── gestures/
│   │   │   │       ├── selection/
│   │   │   │       ├── scene/
│   │   │   │       ├── rendering/
│   │   │   │       ├── adapters/
│   │   │   │       └── overlays/
│   │   │   ├── data/{catalog,whiteboard,html-pages,workbooks,...}/
│   │   │   └── platform/
│   │   └── tests/{unit,component,contracts,integration,fixtures,support}/
│   └── server/
│       ├── src/
│       │   ├── entrypoints/{http,mcp}/
│       │   ├── modules/{archives,catalog,feedback,html-pages,rooms,sharing,whiteboard,workbooks}/
│       │   ├── infrastructure/{platform,adapters}/
│       │   └── bootstrap/
│       └── tests/{unit,contracts,integration,fixtures,support}/
└── packages/
    ├── contracts/proto/luming/studio/v1/
    └── whiteboard-shared/
```

## 作品和目录边界

工作台负责文件夹、搜索、置顶和回收站。每种作品有独立的编辑界面。HTML 页的源码修订走 `data/html-pages` 和后端 `modules/html-pages`，私有 SQLite 记录由 `infrastructure/adapters/html-pages` 持有。白板继续在 `modules/whiteboard` 保存对象，Web 的 SVG 渲染放在 `ui/domain/objects/svg`。Lint 检查各类作品的公开入口、依赖方向和 I/O 归属，HTML 预览的沙箱集中在页面预览组件。

在白板粘贴 SVG 源码后，选择「创建 SVG 图解」或「粘贴为普通文字」。普通文字超过 20,000 字符时会提示缩短，不会只保存开头一段。Agent 可用 `artifact_apply` 创建 `kind: "svg"`。后台按保存版本生成预览缓存，浏览和缩放时可先用缓存，编辑源码时读取保存的 SVG。从 1.0.19 起，画布及版本预览跳过旧 HTML、图解和图表对象，旧数据库记录留在原位。包含这些对象的归档会被拒绝导入。

直接说「在白板画一下订单处理的设计」即可。Studio 默认用 Diagram Design 生成静态浅色图解，整张图可以通过源码继续修改。需要在画布上逐个移动节点时，直接说「每一步都要能拖动和改线」。[绘图规范](skills/luming-studio-ii/references/appearance.md)说明了主题、缺少技能和生成失败时的处理。

在工作台「新建」选择「HTML 页面」。空白样板提供「用 Codex 生成」，独立 Web 提供「复制生成指令」。页面保存后即可运行和评审原型。点左上角的作品名可改名，按 Enter 保存或按 Esc 取消。顶栏中间可切换预览尺寸、放大和缩小，点百分比恢复适合窗口。点右上角时钟查看版本历史和当前版次。发现新版本时，点「查看新版」才会切换。主动切换版本会重置页面内部状态。网格首屏由本机 Chrome 或 Edge 在隔离的临时环境渲染，按源码版次缓存。浏览器不可用时仍可打开作品。

打开已保存的 HTML 页面后，点右上角的「备注」，在预览中点选元素或框选区域，写下修改说明，再点向上箭头「附加到草稿」。说明和所选位置进入当前 Codex 对话草稿，用户查看后自行发送。选区说明只进入草稿，页面中不新增备注记录。

Agent 用 `html_page_write` 创建和保存完整源码，用 `html_page_read` 查源码和修订，改名、移动和回收用 `html_page_manage`。已有备注仍可凭 `pageId` 和 `noteId` 用旧读取接口查看。项目内搜索可以找到白板、HTML 页面、文档和工作簿。全库查询可通过 `kinds` 指定作品类型。

### 文档、选区与任务交接

在目标目录新建文档，也可以用「实施方案」模板开始写。左侧目录随标题层级生成；收起整栏可以腾出阅读空间，展开后继续定位当前章节。点顶栏的「备注」，选中正文或任务，写下对 Agent 的要求，点向上箭头「附加到草稿」。核对选区和说明后，在 Codex 中自行发送。Agent 用 `artifact_context` 获取指定保存版本和范围的 Markdown。工作簿保存字段和用例，文档引用相应范围，白板和 HTML 可作为设计讨论的来源。

在支持作品提及的 Codex 宿主中，用 `@` 选择文档或工作簿，然后写明要读取的章节、任务或表格范围。一次请求可以引用两种作品。

在文档任务的「前置任务」中勾选需要先完成的任务，或明确选「无前置任务」。留空表示还没指定。「验收摘要」写完成后怎样检查，详细步骤可留在正文。用「关联设计依据」勾选执行者要读的规则、表格和插图。多个任务可以共用同一份依据。

让 Agent 分工时，将文档链接附到对话。主 Agent 可以一次取得所选版次的任务目录，按前置关系分派。每位执行者用自己的任务编号读取正文和依据，需要原图时再单独读取。同一位执行者可以合并读取多个任务，共用段落只取一次。具体参数见[文档读取与修改](skills/luming-studio-ii/references/operations.md#独立文档)。

从「分享」导出 Word、Markdown 或离线 HTML。后续用外部软件编辑下载件时，Studio 继续保留导出时所依据的作品版本。

### 表格工作簿和文件导出

在工作台进入目标文件夹，通过「新建」创建表格工作簿。工作表使用 FortuneSheet 编辑。单击选择单元格，双击编辑，在地址框可定位到 `E8` 等位置。选区支持粘贴矩形数据、撤销和重做。底部标签切换工作表，首行作为文本列名。搜索和筛选后，保存的字段编号仍为原值；已有文本编号如 `07` 保留前导零。

在数据区输入 `=E7+D8-C8` 可计算余额。修改引用的收入或支出时，余额会重算；跨工作表引用可写为 `='收支明细'!E9`。保存状态显示为「已保存」后再导出。金额格式、下拉验证和图表跟随工作表保存。「插入图表」可为范围选择柱状图、条形图、折线图或饼图。范围首行为系列名称，首列为类别。

要让 Codex 用表格里的信息回答问题或完成任务，可以在请求中指定工作簿、工作表和范围。Codex 用 `artifact_context` 获取带保存版本和范围的 CSV，按需用 `workbook_read` 查找关键词或逐格核对公式和格式。用户要求修改时，用范围返回的 `revision` 作为 `expectedRevision`。用 `workbook_write` 按地址写值或按稳定行列 ID 修改离散格，用 `workbook_batch` 一次提交数据、格式和图表，用 `workbook_manage` 建表或改结构。保存后按回执的 `revision` 回读核对。收到版本冲突时，重新读取目标范围，再根据当前值决定改动。

Agent 还可用 `apply_batch` 在一个保存版本内批量写入矩形区域、设置单元格格式、类别验证、冻结、行列尺寸和图表。用 `workbook_read` 核对值、公式、格式及图表范围，完成后用 `workbook_export` 导出核对过的版本。

点顶栏的「备注」，再点击或拖动选择单元格。按住 Ctrl 或 ⌘ 可追加选区。在选区旁的输入框中写下说明，再点向上箭头「附加到草稿」。说明随工作表、选区和保存版本进入当前对话草稿，用户查看后自行发送。选区说明只进入草稿，工作簿中不新增备注记录。已有备注仍可凭 `workbookId` 和 `noteId` 用 `workbook_read` 读取。

点页头的「版本历史」可只读查看已保存的工作表，再返回最新版本继续编辑。右上角「分享」导出正在查看的版本。Excel 工作簿（`.xlsx`）保留公式、图表和所有工作表，包括筛选隐藏的行。离线 HTML（`.html`）可切换工作表、查看计算结果、基本格式及图表源区域。Agent 使用 `workbook_export` 时传 `format: "html"` 可导出同一份阅读页，默认格式为 Excel。独立 HTML 作品的「分享」仍下载该页面及其支持的 Studio 托管素材。

## 对话面板与打包

通过 Codex 对话顶部的「＋」打开「鹿鸣 · Luming Studio II」。面板把业务请求交给 App 专用 MCP 桥，Web 直接调用同一 Protobuf 服务。长期后台按独立的 II 数据根复用，房主切换本机或局域网分享时才启用相应的访客入口。

从 HTML 页面或工作簿附加选区需要宿主支持当前对话草稿。独立 Web 仍可写说明，输入框会提示在 Codex 对话中打开作品后附加。

面板连接时核对服务实例、协议和安装包的构建指纹。同一数据根内，相同构建的 MCP 进程共享后台。打开的面板、正在处理的请求和最近的访客活动会延后交接，期间访客继续读取该实例启动时的 Web 资源。后台空闲后可自行退出，让新构建接手。旧后台缺少交接协议时，先保存编辑并结束旧后台，再用新包重开。

```sh
pnpm --filter @codexworkbench/luming-studio-ii build:runtime
```

独立打包和仓库构建都会先检查已发布的 Protobuf 协议，再运行前后端 Lint 和类型检查。分发时请保留完整的 `runtime/` 目录。MCP 入口 `server.mjs` 和后台 `backend.mjs` 共用同目录的 `shared.mjs`，仅更新共享模块也会改变构建指纹。SVG 预览与大工作簿导出分别打包为 `svg-preview-worker.mjs` 和 `workbook-export-worker.mjs`。同目录还包含渲染所需的 `resvg.wasm`、面板页面 `app.html` 和独立 Web 文件 `web/`。

同一服务的 XLSX 请求依次导出，小表也可能等待前一份文件生成。排队时只保留请求，轮到时才读取指定版本，已断开的请求会跳过。各行数据数组长度之和达到 8,192 时，服务用单独的线程生成 XLSX，期间仍能处理其他读取。首次启动线程会有额外开销，连续空闲 15 秒后释放线程。小表沿用直接导出。HTML 导出不进入这条队列。

打包验证从隔离副本通过 stdio 启动插件，检查资源读取、App 请求、归档分块、冻结来源、Agent 建议和人工接受。房主在白板的「备注列表」处理私人建议，也可在参与者菜单看到 Agent 的实际工作范围。

本机分享和局域网分享分别保存首次成功监听的地址和端口。重启后沿用原绑定，已分发的邀请链接继续使用原地址。原端口被占用或原网络地址不可用时，房主可在分享面板查看原因，处理后重试。旧版本没有记录的监听地址从升级后的首次成功绑定开始保存。

## 依赖与状态归属

- Web 采用 React、TypeScript 和 Vite。页面协调跨 Surface 的用户动作，Surface 管理局部流程，数据层持有服务确认的投影。画布运行时处理手势、视口和绘制预览。
- 后端先用 Node.js 和 TypeScript。HTTP 与 MCP 入口调用同一应用用例。领域维护业务规则，消费方定义出站端口，由基础设施实现，启动层负责装配。跨上下文同步协作走公开应用服务，持久化提交后分发集成事件。
- 前后端业务协议采用 Protobuf，模式放在 `packages/contracts/proto/luming/studio/v1/`。协议版本独立于插件版本。后续 Rust 服务端沿用这一协议和同一套行为验收，Codex 宿主接入继续使用 MCP JSON-RPC。
- 对话面板和 MCP 桥从 `packages/contracts/src/mcp-panel.ts` 读取显式登记的方法。白板限定会话使用实际请求的 Protobuf 描述符确认白板 ID。访客和 Agent 入口按自己的权限开放操作。
- Web 画布与服务端导出共用 `packages/whiteboard-shared` 的连接线路由、富文本解析和贴纸图元。该包独立检查运行时依赖，用相同的输入与预期输出校验两端依赖的行为。
- 浏览器和局域网访客使用二进制 gRPC-Web 订阅 `BoardRoomService.StreamBoardRoomEvents`，现有 SSE 入口继续可用。创建、保存和查回执仍是单次调用。房间事件按权限范围分配游标，访客接收已授权的协作更新，房主另可接收私人建议的更新通知。
- Codex 面板通过应用专用工具调用 `WaitBoardRoomEvents`。有事件时立即返回，空闲请求最多保留 20 秒；隐藏面板时取消等待，恢复时携带游标续读。事件超出保留范围时读取房间快照。宿主支持恢复视图上下文时，重新打开面板可恢复白板、选区和相机。

前端的 `ui/base` 提供按钮、菜单等交互原语，组件样式随组件共置。`ui/domain` 提供多个 Surface 共用的画布和内容组件。画布将视口、手势、选区、场景、对象呈现、适配器和覆盖层分开，局部预览留在当前画布会话。`platform` 适配浏览器、Codex 及传输。

后端的 `infrastructure/platform` 提供数据库连接、事务、时钟、文件和消息等通用能力。`infrastructure/adapters` 复用这些能力，落实白板存储、归档、素材和事件发布端口。其他业务上下文随实际用例增加。

前端集成测试使用 AppMock 挂载真实应用并替换宿主和 I/O。后端集成测试使用真实服务和隔离的 SQLite 数据根。夹具存放样本数据，测试支持目录负责环境、时钟和资源清理。

## 主题与组件样式

Web 和 MCP 面板通过 [app.css](apps/web/src/app/app.css) 引入同一份 [主题 Token](apps/web/src/ui/theme/tokens.css)。[DESIGN.md](DESIGN.md) 按 [Google 规范](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md) 记录明暗颜色、字阶、圆角、间距、动效和组件用法。[design.mjs](design.mjs) 读取官方解析器解析后的值，生成 [design.css](apps/web/src/ui/theme/design.css)。外壳通过 `data-theme` 同步 `color-scheme`，`light-dark()` 让挂载到文档根的弹层也能按模式取色。

- 在 `ui/base/<控件名>/` 定义控件的外观、尺寸和状态。主按钮直接使用 `<Button variant="primary" label="创建" />`，按钮自身处理悬停、按下、键盘焦点、忙碌和禁用。
- 在 `surfaces/<业务名>/` 排版。优先使用共享控件，确实需要专用样式时直接引用语义变量。当前项用 `--studio-ui-selected` 和 `--studio-ui-selected-text`，用 `--studio-ui-accent` 标出边缘。必要控件边线用 `--studio-ui-control-border`，装饰分隔线用 `--studio-ui-border`。
- 在 `ui/domain/` 区分操作界面和作品内容。工具、菜单和焦点使用界面 Token，文档纸张、单元格格式、图形和笔迹保留作品配色。动效只用于局部反馈，置于 `prefers-reduced-motion: no-preference` 下。输入、拖动、关闭和焦点转移直接生效。

在仓库根目录安装依赖后，进入 `plugins/luming-studio-ii/` 执行下列命令。工具版本固定在开发依赖中，用户安装插件时无需另装。同步只写主题 CSS，组件的布局和交互在各自源码里实现。Web Lint 会检查生成结果。复查时从实际入口查看明暗模式、键盘回焦、浮层避让和用户作品原色。

```sh
pnpm exec designmd spec
pnpm exec designmd lint DESIGN.md
pnpm design:sync
pnpm check:design
```

## 基础控件

使用 Web 包的 `@codexworkbench/luming-studio-ii-web/ui/base` 或对应的 `apps/web/src/ui/base/index.ts` 入口。属性和事件描述可观察的状态与操作，句柄只提供声明过的交互方法。控件之间依赖对方的公开组件和类型。网络、持久化和宿主能力通过应用层接入。

每个公开控件在 `apps/web/tests/component/` 提供同名 `.test.tsx` 文件，从公开入口验收属性、事件和句柄。测试使用受同一边界约束的基础控件夹具。Lint 在 `src` 和 `tests` 检查通用规范及导入边界，禁止测试替换被测控件或跳过用例。

```sh
pnpm --filter @codexworkbench/luming-studio-ii-web check
pnpm --filter @codexworkbench/luming-studio-ii-web test
pnpm --filter @codexworkbench/luming-studio-ii-web build
```

构建通过 Lint、类型和测试门禁后生成 ESM 与 CSS。

## Canvas 独立验收

画布从 `@codexworkbench/luming-studio-ii-web/ui/domain/canvas` 使用。调用方通过场景、属性、观察事件、编辑意图和句柄与 Canvas 交互。Canvas 专用 Lint 检查公开入口、内部模块依赖、I/O 及测试边界。

验收页支持单次放置、框选、拖动吸附、多选变形、笔迹、连接点和折点。用「确认当前」或「拒绝当前」观察几何意图与回执。用「定位对象」查看文档、待办、表格、图解、图片、视频、链接、便签、贴纸和形状。正文编辑走独立的版本化回执。

```sh
pnpm --filter @codexworkbench/luming-studio-ii-web preview:canvas
```

### Canvas 对象扩展

Studio 通过 `objectExtensions` 装配内置定义。扩展按 `kind` 声明放置预设、变形与连线能力、正文交互方式，可选提供边界和命中计算。自定义类型使用 `example:badge` 形式的标识。

Canvas 管理图层、选区、手势、焦点和裁剪。对象的 `View` 接收几何投影和独立的 `payloadById` 载荷，按自身规则管理正文与编辑状态。通过 `request` 提交操作时，Canvas 附上当前对象身份，宿主按预期版本返回确认或拒绝。对象可在草稿和编辑会话期间报告保活，Canvas 在对象有在途请求时也会保留挂载。

对象注册文件只能引用 Canvas 的公开类型。Canvas 通过注册表调用对象能力。白板为文档扩展提供素材读写，只读预览可读取获准的文档素材，上传随对象和编辑权限生效。独立 HTML 页面通过自己的 Surface 读取源码并运行预览。源码与组件测试都受依赖门禁约束，测试通过公开入口执行真实模块。

按终端中的本地 Vite 地址打开 `/tests/fixtures/canvas/`。验收页用基础控件提供工具切换和模拟回执，可以检查预览、确认、拒绝、迟到确认及原生输入。

## 首个业务闭环

首批运行代码接入前建立源码和测试的 Lint、类型检查与构建门禁。首个闭环覆盖开板、移动对象与保存回执。前端立即预览手势，服务端校验授权与版本后提交变更，回执更新前端的确认投影。验证覆盖前端组件与 AppMock、协议往返、真实 SQLite 写入和失败恢复。

目录分工依据白板「Luming Studio 架构设计」中的「前端目录与文件归属」「后端目标目录」和 Protobuf 契约图。

### 一期白板协议

`luming.studio.v1.WhiteboardService` 定义「实施计划设计」第一阶段的四个操作。消息按场景、对象正文和服务入口拆分，HTTP 路由和身份解析由接入适配器实现。

| 操作 | 数据与结果 |
| --- | --- |
| `GetBoardScene` | 返回按图层排序的对象元数据及白板访问权限。连接线的端点和折点随几何返回。 |
| `GetObjectPayloads` | 按对象 ID 批量请求。每项返回带正文版本的类型化载荷或不可用原因，其他对象的结果可独立使用。 |
| `MoveObjects` | 一条命令携带白板 ID、命令 ID、画布坐标位移和全部目标对象的预期几何版本。回执区分成功、冲突和拒绝。 |
| `GetCommandReceipt` | 按白板和命令 ID 查询当前操作者有权读取的留存回执。暂无记录时，前端继续保留结果未知状态。 |

- `board_revision` 表示白板提交进度。移动校验每个受影响对象的 `geometry_version`，正文读取和合并使用独立的 `payload_version`。版本采用带存在性的 `uint64`，映射到 Canvas 的 `number` 前要校验整数精度。
- 墨迹元数据带边界和笔宽，采样点按需读取。前端适配时以边界占位，加载采样点后将其补入 Canvas 的墨迹几何，供绘制和精确命中。自定义对象使用开放的 `kind`，扩展正文带 `schema_id` 并由注册的解析器读取。
- 服务端先校验白板访问权限，再依据操作者、白板和命令 ID 查询留存回执。相同规范化命令可复用留存回执。沿用同一 ID 的不同内容会被拒绝。
- 新移动命令校验写入权限、目标集合、锁定与版本。每个目标 ID 只出现一次。分组或父子关系改变移动范围时，推进受影响对象的几何版本。成功时在同一次事务推进几何与白板版本并写入回执。
- 移动回执只返回受影响对象的确认投影。前端按对象 ID 和几何版本合并，并保留既有图层顺序和较新的正文投影。

```sh
pnpm --filter @codexworkbench/luming-studio-ii-contracts build
```

该命令运行 Buf 格式、Lint、编译、协议兼容检查与二进制契约测试。仓库检查和构建入口也执行协议兼容检查，使用已入库的 [1.0.4 协议基线](packages/contracts/compatibility/README.md)。

### 一期后端

服务端使用 Node.js、TypeScript 和 `node:sqlite`。协议包生成的 JavaScript 和声明由 HTTP 入口使用。白板应用服务通过仓储端口读取和提交，SQLite 适配器持有表结构和 SQL。

`POST /luming.studio.v1.WhiteboardService/{Method}` 接收和返回 `application/protobuf`。业务拒绝与冲突通过 `CommandReceipt` 表达。读取权限和操作者身份由服务端的接入上下文与白板成员记录确定。

SQLite 将白板、成员、场景元数据、对象正文和成功回执分别保存。几何与正文版本独立推进。正文在自己的记录中保存结构化数据。服务端按白板和对象 ID 读取，移动只更新目标几何及版次并留存成功回执。

服务端构建先运行通用代码规则、分层依赖检查、类型检查和 Lint 契约测试，再执行领域与真实 SQLite 的集成测试。源码、测试和规则文件沿用 Studio 的格式、复杂度、无注释与异步约束。

`packages/contracts` 和 `packages/whiteboard-shared` 的手写 JavaScript、TypeScript、测试及检查脚本共用 `studio/no-source-comments`。两个包各自的 `pnpm lint` 和 `pnpm check` 都执行它，协议生成物由 Buf 的检查与兼容性测试覆盖。

```sh
pnpm --filter @codexworkbench/luming-studio-ii-server build
```

本机运行使用 `pnpm --filter @codexworkbench/luming-studio-ii-server start`。启动前为服务进程设置 `LUMING_STUDIO_II_DB`、`LUMING_STUDIO_II_ACTOR` 和 `LUMING_STUDIO_II_TOKEN`。请求携带 `Authorization: Bearer <token>`。可选的 `LUMING_STUDIO_II_PORT` 指定端口，缺省时选择可用端口。服务绑定 `127.0.0.1` 并在启动后输出地址。集成测试使用自己创建的临时库和种子白板。

### 一期前端

白板编辑 Surface 使用 Canvas、对象扩展和基础控件。开板先读场景，可见对象再按正文版本分批读取。拖动在 Canvas 中立即预览，松手后提交移动命令。创建对象后可以继续选择、取消选择或调整新对象的尺寸。服务端回执确认持久化版本，结果未知时可以查询原命令。

两人同时编辑一篇文档时，冲突弹窗会显示最新正文与本地草稿。「保存此草稿」将本地对块、顺序和标题的修改应用到最新版本。若目标段落已删除，或比较期间又有新版本，编辑器保留草稿供继续核对。

协作者的姓名光标表示鼠标位置，对象上的「正在编辑」表示编辑目标。两者可以不同。拖动时其他人看到的是临时位置，松手后才提交，按 Esc 可取消拖动。正在输入文字时，Esc 退出编辑，已自动提交的内容仍保留。

文档输入在等待自动保存时会保留为本机草稿。浏览器后退或刷新后，用同一身份重开白板，可从「本机草稿」比较和恢复未提交的内容。已经发送的保存命令保留原命令 ID，恢复流程据此查询服务端回执。若人与 Agent 同时修改同一对象，出现冲突时先比较共享版和本机稿。工作范围不授予独占编辑权。

访客写备注期间对象被移动，可以在确认新位置后继续提交。私人建议由房主预览，采纳后共享内容随之变化。窄窗先查看建议，再点「确认应用到白板」。附加到 Codex 仅填入草稿。如果未收到明确结果，请先核对对话草稿再决定是否重新附加。

Web 子项目的架构 Lint 约束层间依赖和公开入口。Protobuf 编解码由数据层负责，浏览器网络和命令 ID 由平台层提供。集成测试通过 AppMock 挂载真实应用，在传输边界注入二进制请求和响应。

本机预览时，将 `LUMING_STUDIO_II_WEB_API` 设为后端输出的环回地址，并使用与后端一致的 `LUMING_STUDIO_II_TOKEN`。运行下列命令，然后在终端显示的 URL 后加上 `?board=<白板 ID>`。Vite 在同源代理中附加认证头。

```sh
pnpm --filter @codexworkbench/luming-studio-ii-web preview:whiteboard
```

Web 构建在原有控件库输出之外提供 `apps/web/dist/app/`。部署该页面时，宿主需要在同源地址提供白板服务路由和认证。

### 工作台目录

Web 根路径进入工作台。搜索、排序和分页从 `BoardCatalogService` 读取目录摘要。新建白板通过命令 ID 获取回执，目录、空白场景、创建者权限和成功回执一起提交。打开白板后使用既有的 `WhiteboardService`，`?board=<白板 ID>` 可直接定位白板。

作品库可按 Codex 项目整理白板、HTML 页面、文档和工作簿。Agent 核实当前聊天所属项目后，可在首件作品创建时一并建档。已绑定的宿主项目改名或移址时，可用已核实的宿主引用同步显示信息，原项目 ID 和作品继续有效。独立 Web 按窗口选择项目，旧库保留原有作品和文件夹。展开「未归入项目」可直接看到普通文件夹和作品。空间栏内按名称查找项目，进入后点「所有空间」返回。

在项目根搜索时，结果包含整个项目。进入文件夹后默认只搜索本层，点「筛选范围」可扩大到子目录、项目或全库。同项目切换文件夹时保留关键词、类型和标签。扩大到全库时清除项目标签。点「清除」回到当前目录，打开作品后返回可接着浏览。

作品菜单里的「编辑标签」可给作品添加多个标签。项目行的「管理标签」可新建、改名、选色或停用标签。顶栏「筛选作品」支持全部匹配、任一匹配和无标签，可叠加标题与作品形式。项目行没有删除或手动归档操作。当前缺少可靠宿主移除信号时，库会保留项目。[Agent 项目操作指南](skills/luming-studio-ii/references/project-library.md)

工作台、白板、HTML 页面和回收站通过 `apps/web/src/app/routes.ts` 登记。`?page=<页面 ID>` 可直接打开独立 HTML 页面。架构 Lint 校验页面目录和装配入口。跨页的操作通知由 `apps/web/src/app/shell/operation-notice/` 呈现。

### 导入作品

工作台的「＋」菜单接收版本为 `4` 的 `.studio.zip`。导入旧版备份会保留最后保存的板面及其素材。Studio II 导出的「完整作品备份」同时包含可恢复的历史、批注、冻结来源和历史引用的素材。从项目目录导入时，新副本也归入「未归入项目」。导入者成为所有者，需要共享时重新邀请成员。导入结果未知时，先核对原命令，避免把同一归档再次作为新作品导入。

服务端先验证归档，在同一个 SQLite 事务中写入白板、素材索引、恢复记录和命令回执。用同一命令 ID 重试可以取回原结果。单项素材上限为 20 MiB，归档文件上限为 128 MiB。

新建、复制和导入共用首次登记操作，白板、所有者、初始成员和目录条目一起提交。各入口分别保存自己的命令回执，完整备份保留历史中实际引用的素材。

`POST /luming.studio.v1.BoardArchiveService/ImportBoardArchive` 接收 `application/zip` 和 `X-Studio-Command-Id`，返回 Protobuf 回执。`GetArchiveImportReceipt` 查询当前操作者的回执。导入素材通过受白板成员权限保护的 `/studio-archive-assets/` 路径读取。本机预览的同源代理配置已包含这些路径。

### 作品管理与回收站

作品所有者可从工作台卡片或列表菜单重命名、固定和移入回收站。从工作台导航进入「回收站」。筛选菜单只调整作品类型和可用的标签条件。点左上返回可回到最近作品并清空查询。回收站可搜索、恢复，也可确认后清理可见的所选作品。列表刷新会清除已不可见的选择。

浏览目录时，先显示子文件夹，再显示置顶作品和普通作品。各组按名称升序排列，「章节 2」排在「章节 10」之前。白板、HTML 页面、工作簿和文档一起按标题排列，同名时最近修改的在前。改名后作品会移到新标题对应的位置。

从 1.0.41 起，新建文件夹、改名或更换父目录会记录文件夹自身的修改时间。编辑其中的作品不会改变文件夹顺序。旧文件夹缺少历史时间时，排在有时间的同名文件夹之后。时间相同或都未知时按 ID 排列。

从普通文件夹的「更多」菜单选择「删除文件夹」。默认只移除这一层，直接作品和子文件夹上移到原父目录。勾选「同时删除所有子文件夹和作品」会整组回收；在回收站恢复该批次可找回原来的层级，之前单独回收的作品仍留在回收站。

回收站沿用工作台的列表或网格偏好。列表用紧凑行显示文件夹与作品，窄面板可从行尾菜单操作。对已解散的文件夹选择「永久删除」只会移除恢复记录；对整组回收的文件夹，确认框显示当前将删除的子文件夹、白板和 HTML 页面数量。确认前内容有变化时需要重新核对范围。

作品移入回收站后，房主可以用原白板地址只读查看。移入和恢复分别记录一个版次。恢复沿用原白板 ID、内容、素材和固定状态。

回收站通过 `BoardCatalogService.ListWorks` 加 `trashed: true` 读取作品，使用 `ManageBoard`、`ManageHtmlPage` 和 `PurgeBoards` 恢复或清理。写入校验目录条目版本，通过原命令 ID 查询回执。清空先收齐确认时的作品和版本，每批最多提交 100 项。服务端逐项检查所有者、回收状态和版本，并在 SQLite 事务中保存批次结果。

## Studio II E2E

`e2e/` 按用户流程组织，默认在 `ii` Playwright 项目运行 Studio II 预构建包。每个用例有单独的浏览器上下文、本机端口和临时数据目录。回收站组从工作台入口开始，覆盖浏览、选择、恢复、永久删除、清空和重启验证。

`e2e/support/` 管理运行时、测试数据和截图。用例通过共享夹具创建合成白板，再使用可访问名称操作页面。

`check:e2e` 纳入仓库 `pnpm check`。用例直接访问数据库或业务 API、改写浏览器内部状态、硬编码导航目标或跳过用例都会触发错误。共享夹具可在重试用例中中断一次目录读取，后续请求和页面反馈由真实运行包处理。

```sh
pnpm --filter @codexworkbench/luming-studio-ii exec playwright install chromium --only-shell
pnpm --filter @codexworkbench/luming-studio-ii test:e2e recycle-bin
pnpm --filter @codexworkbench/luming-studio-ii test:e2e workbench
```

工作台按浏览与导航、展示与偏好、新建白板、作品管理、复制分享链接和文件导入六个业务区验收。导入回执丢失的用例验证恢复路径，并检查同一归档只导入一份。

指定分组的截图、失败 trace 和 Playwright JSON 写入 `artifacts/luming-studio-ii/v<版本>/e2e/<分组>/run/`。

### 白板绘图技能回归

每条请求交给一个不继承讨论历史的 Agent。只提供待测技能入口、请求原文、专用测试白板 ID 和互不重叠的范围。保留实际读取的参考、写入命令和保存版次。验收者单独对照下表，不把预期传给执行者。

| 请求原文 | 验收重点 |
| --- | --- |
| 画一下订单处理的设计，解释为什么先校验库存再扣款。库存不足要提示补货。 | Flowchart 的缺货分支不经过扣款。 |
| 把头脑风暴整理成客户留存思维导图，分新手引导、持续使用、流失召回。 | Tree 的三条分支同级。 |
| 画一张客户、订单、明细和商品的 UML 类图，标出数量关系。 | UML class 的基数可读，组合菱形在订单端。 |
| 画下单时序图，区分预留成功再扣款、库存不足直接返回。 | Sequence 的请求和返回方向正确。 |
| 在白板画一下订单系统架构，标出同步调用和异步通知。 | Architecture 的服务边界和调用方向可辨。 |
| 用三个能分别拖动和改线的步骤画补货流程，旁边放一张便签。 | 拖动中间节点时两侧线端跟随，改接后重开仍保留，便签独立。 |

前五项分别核实 Agent 使用了 Diagram Design，并按保存版次回读 `objects` 和 `source`。每张图应为一个静态浅色 `svg` 对象，图内标识唯一。用明暗画布检查正常倍率和低于 25% 的概览。再指定其他主题、局部改一处文字，检查主题、对象 ID 和未修改的节点。

另在缺少 Diagram Design 的上下文重复首项，检查是否说明原因并交付内置 SVG。追加「必须使用 Diagram Design」或模拟生成反复失败，确认没有改写原作或自动切换到原生节点。

### 界面刷新回归

发布 Studio II 前，从仓库根目录依次运行 `pnpm build` 和 `pnpm test:studio-ii-release`。首次运行先按上面的命令安装 Chromium。Git 标签触发的 macOS 和 Windows 检查也会在构建后执行同一组用例。

工作簿的发布回归使用真实浏览器打开编辑器、数据验证、右键菜单和图表选择器。文字对比度在实际显示文字的节点上测量，并核对它在当前状态下的有效背景色。下拉项分别检查普通、选中、悬停和焦点状态；边框样式测量绘制线型的 SVG 描边。检查时保留工作表作者指定的字体色和底色。金额格应在编辑时显示原数值，退出后恢复工作表设置的货币和小数位格式。

当前用例在两个窗口打开同一份任务清单，分别勾选和取消勾选，并延迟新版正文返回。等待期间，操作窗口应保留复选框和勾选结果，另一窗口应能继续阅读清单。测试逐帧记录复选框状态，并比较标题、未操作任务等区域的像素。新增同类回归时，让旧实现先在等待期间失败，再用发布运行包验证修复。

## 性能基准

用合成白板测开板、拖动、平移、缩放、保存及保留历史的服务写入。命令、计时边界和离线 HTML 报告位置见[白板性能基准](benchmarks/README.md)。

## 第三方组件与补丁

- **工作簿导出**使用 `write-excel-file@4.1.8` 生成 XLSX，使用 `fflate@0.8.3` 写入压缩部件。写入 Excel 字符串时复用[上游 v4.1.10 的转义方式](https://github.com/catamphetamine/write-excel-file/pull/26)，保留 `_x0041_` 一类的字面文本。
- **工作簿编辑器**使用 FortuneSheet React/Core 1.0.4、Formula Parser 0.2.13（MIT）和 Apache ECharts 6.1.0（Apache-2.0）。仓库补丁支持在禁止动态代码生成的宿主中插入行，保留单元格文本并解析剪贴板表格，让公式中的空白引用参与数值运算。[FortuneSheet React 补丁](../../patches/@fortune-sheet__react@1.0.4.patch)还会在关闭工作簿时取消尚未触发的链接提示，避免延迟回调继续持有工作表。
- **文档编辑器**使用 [prosemirror-history 1.5.1](assets/prosemirror-history-license.txt)（MIT）管理撤销和重做。[仓库补丁](../../patches/prosemirror-history@1.5.1.patch)改用弱键缓存记录各组插件的历史选项，让关闭后的编辑视图可以释放。
- **文档导出**使用 docx 9.16.2 生成 Word 文件，使用 Marked 15.0.12 解析 Markdown。docx 使用 nanoid 6.0.2。相关版权与许可随插件分发，详见[文档导出组件许可](assets/document-export-notices.txt)。
