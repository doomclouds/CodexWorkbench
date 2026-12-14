# 对象与协作操作

处理白板对象、HTML 页面、工作簿、资源或协作时阅读。工具按已保存的作品、当前授权和可核对的操作回执工作。

## 从旧操作迁到 Studio

| 需要完成的事 | Studio II 入口 |
| --- | --- |
| 找板、找目标、取得可写版本 | `artifact_list`，再用 `artifact_read` 有界读取 |
| 按工作台目录找作品 | 项目根用 `folder_list({projectId})`，查子目录和翻页时继续传原项目 ID。未归属目录可用 `includeHtmlPages` 和 `includeWorkbooks` 加入对应作品 |
| 整理项目、标签及工作台目录 | [项目归属、标签和文件夹](project-library.md)，含普通文件夹删除和恢复 |
| 了解分区、正文结构或保存态画面 | `artifact_context`，见[按任务读取上下文](context-reading.md) |
| 实际几何和正文写入 | `artifact_activity` 声明范围，`artifact_apply` 提交有序操作 |
| 提议几个版本供用户审阅 | 用已确认冻结 `sourceId` 调 `artifact_suggest`，在备注列表预览或接受 |
| 管理目录与处理回收站 | 白板用 `artifact_manage`，独立 HTML 页面用 `html_page_manage`，也可从工作台或回收站操作 |
| 新建和编辑工作簿 | [读取范围并修改单元格](#表格工作簿) |
| 讨论、署名、回复、编辑与解决 | `artifact_feedback` 或白板备注 |
| 分享范围、角色、链接和成员 | `artifact_share` 或白板分享 |
| 历史、差异、预览与恢复 | `artifact_read` 查历史与差异，在白板历史窗口预览和恢复 |
| 导出、导入和媒体 | `artifact_export` 与 `artifact_manage`，浏览器渲染及文件选择由白板界面完成 |

首次打开 Studio II 时，用户可在 Codex 对话顶部「＋」选择「鹿鸣 · Luming Studio II」。已有标签可切回。`studio_open` 是该入口专用的 App 工具。独立 Web 和访客入口适用相同的内容契约，宿主提供的附件、当前对话及下载能力按实际可用性处理。作品 ID 与名称分离，目录和附件均使用服务给出的稳定标识。

## 画布工具快捷键

启用单键快捷方式时，`1` 选择，`2` 平移，`3` 文字，`4` 分区，`5` 便签，`6` 画笔，`7` 形状，`8` 贴纸，`9` 气泡备注。备注点选时可切换到其他工具或按 Esc 退出。输入、IME、组合键、菜单和角色权限优先。画笔可连续绘制，文档、表格、媒体等从各自的界面入口创建或编辑。

## 回收与永久删除

工作台可移入回收站并从回收站恢复。白板使用 `artifact_manage action: "trash"` 和 `"restore"`，携实际 `boardId`、`expectedEntryVersion` 与稳定 `commandId`。白板改名、固定、创建和复制也使用此工具，按列表或工具回执取得变更后的目录项资料。HTML 页面使用[独立页面的管理工具](#独立-html-页面)。

只有用户明确授权的已回收白板才能永久删除。`purge` 可用单一 `boardId`，或使用 `artifactIds` 指定 1 至 100 个目标。批量提供 `expectedEntryVersions` 并按 `deletedIds` 与各项 `failures` 报告。清空时先在回收站取得完整且明确的删除范围。目录项在提交前被他人恢复时会拒绝永久删除。已获授权的清理范围是插件管理的数据，不延伸到用户自己的下载文件和来源文件。

遇到结果未知，用 `artifact_manage action: "receipt"` 和原 `commandId` 核对。归档导入回执加 `receiptKind: "archive"`。按实际回执决定是否继续，用原命令重试原输入。

## 批量与并发

先核实目标几何、正文与版本，分开几何、正文和目录操作。更新几何沿用已保存的其他属性，修改源码保留几何与状态。新对象、复制对象和附件均保留各自身份，在同组复制时核对相互关系。删除前查清分区子项、组成员和连接线的级联影响，并为实际写入覆盖完整工作范围。

`artifact_apply.operations` 每批 1 至 60 项，按给定顺序原子处理。几何对象目标携实际 `expectedGeometryVersion`，内容携 `expectedPayloadVersion`。样式和层级等另有必要前置值时沿用实际字段。每个操作只使用它拥有的一种输入分支。具体形状和负载见[白板对象格式](whiteboard-format.md)。

以 `receipt.applied.boardRevision` 确认已保存版次。收到 `detailsOmitted: true` 时，回执精简了对象或正文细节。按本次变更的目标 ID 回读该版次，核对整批结果。

失联时先用 `artifact_read` 的 `operation-receipt` 模式查询，把原 `artifact_apply` 的 `boardId`、`taskId`、`generation`、`commandId` 和 `operations` 原样传入。查询只核对已提交的写入，同一连接结束工作区后也可以读回原回执。收到 `COMMIT_RESULT_UNKNOWN` 时核对实际对象状态和授权，再决定是否重送。冲突时保留意图，重读并比较当前值，重新声明需要修改的范围和版本。

建议提交与直接写入有不同授权。收到备注附件的 `sourceRef` 用来读取证据，`sourceId` 用来提交建议。`artifact_suggest` 的 2 至 4 个选项可以用 `edit` 或有序 `operations` 描述。候选方案应根据冻结范围与当前对象版本构造。用户明确选择才把建议写入正文，已经应用的方案从备注列表的实际撤回动作处理。见[建议方案与预览](ideas.md)。

## 元素的用途和保留字段

| 类型 | 核对重点 |
| --- | --- |
| 文字、形状、便签 | 标题层次、字号、换行、对齐、填充及语义标签 |
| 分区和组 | 表达范围、阶段及归属，内部成员、附属对象和实际世界边界 |
| 笔迹和连接线 | 保留原始点、端点、侧边、路由、线宽、箭头方向及标签 |
| 图片和视频 | 保持原资源、裁剪、宽高比例、视频源与封面 |
| 表格和待办 | 稳定行列或任务身份、文字、状态和来源引用 |
| 链接和贴纸 | 真实目标 URL、合法贴纸 ID、附着关系与真实作者 |
| SVG 图解 | 外层几何、可编辑源码、正文版本和稳定的节点标识 |
| 文档 | 纸张外观、正文块的身份、结构、样式和图片资源 |

## 箭头的构成与路线

先确定两端表达的关系，然后选择对象绑定或自由坐标。绑定关系随实际对象位置变化。对称、双向与单向关系分别选对应头部。修正方向时同时核实起终点、端口、头部、转折与标签位置。尽量让有意义的端口接触节点边缘，并留出标签宽度与展现空间。

直线与正交折线优先。已有 `bends` 或 `relativeBends` 时沿用它的表示方式。复杂的绕障以实际画面为依据。图解内部节点用于图面关系，只有实际存在的原生目标才能获得对象绑定。字段见[箭头对象格式](whiteboard-format.md#箭头)。

## 媒体与绘图

需要在白板使用本地媒体时，调用 `artifact_manage action: "asset-import"`，给定 `boardId`、稳定 `commandId` 和用户指定或本次任务生成的绝对 `assetPath`。上传素材最大 20 MiB。保存媒体时沿用实际返回的 `asset.src`。Agent 导入素材与专用图片或视频放置是两个操作。现有媒体可以按对象读出并校验可用性。独立图片、视频对象可用白板对应上传入口完成放置。

`artifact_read mode: "assets"` 或 `artifact_manage action: "asset-list"` 有界读取资源目录。已授权的单项可以使用 `artifact_read mode: "resource", assetId`。`asset-delete` 给稳定 `assetId`，引用检查与结果以服务为准。不能确认结果时查资源列表，再按原 ID 重试。编辑页面、历史或备注仍引用素材时先处理实际引用。示意素材的构图与绘制方法见[图片与素描](pictures.md)，SVG 图解直接提交源码，按实际画面与离线导出检查。

## 独立文档

- 从作品链接分派任务时，直接用 `artifact_context({workUri: "studio://works/document/<文档ID>/<保存版次>"})`。链接已经指定了作品和版次，也可以改用 `{documentId, revision}`。返回的 `tasks` 包含编号、标题、已声明的前置任务和验收摘要。按 `dependsOn` 安排顺序，缺少该字段表示未指定，空数组表示明确无前置。没有任务时按目录中的章节或块 ID 读取。
- 独立执行者把索引中对应的 `read` 原样传给 `artifact_context`，获取任务正文及其关联依据。大型目录只返回简表时，按 `indexNotice` 指引，用同一文档 ID、版次及任务编号读取。若有新版提示，保持所选版次阅读，切换前重新核对目标与差异。
- 需要图源时将 `media` 中对应的参数传给 `document_read`，也可用图旁的块 ID 和返回的保存版次。用 `{action: "image", documentId, revision, blockId}` 取单张 PNG 或 JPEG 原图，用 `{action: "svg", documentId, revision, blockId}` 取单张插图的 SVG。目录和任务正文只提供图注与定位信息。
- 同一会话可传 `{documentId, revision, taskIds: ["T1", "T2"]}`，共用块只返回一次。`taskBlocks` 标明各任务对应的块。需要继续读时，只把自己完整读过的同版正文块通过 `knownBlocks: {documentId, revision, blockIds}` 传入。`skippedBlockIds` 列出本次跳过的块。选区片段、未取得的依据和其他会话读过的内容都不能算作已读。超过单次限制时按同版次分批读取。
- 创建或替换任务块时，`dependsOn` 只填本文档的其他任务 ID，避免循环依赖。`acceptanceSummary` 可填写简短的验收条件，最多 240 个 UTF-16 单元。用 `relatedBlockIds` 关联执行该任务所需的共同约束、接口、图表和用例。前置关系只说明执行顺序，需要一并阅读的依据要明确关联。
- 用户附加的选区带有已保存的版次。将附件指定的参数传给 `artifact_context`，直接使用返回的 Markdown。章节用 `sectionId`，任务用 `taskId`，指定块用 `blockIds`。精确文字范围要保留起止块、`startOffset`、`endOffset`，沿用附件给出的 UTF-16 偏移。
- `@` 作品引用中的文档 ID、工作簿 ID 和保存版次可以分别用于定位两份材料。例如取「异常处理」任务的规则，再取「测试向量」中 V07 和 V08 的预期值。需要核对 SVG 源码时，用 `document_read({action:"svg",documentId,revision,blockId})`。源版读取失败时，报告缺少的依据。
- 完整撰写新文档用 `document_write` 的 `create`。已有文档的局部修改先用 `document_read` 的 `blocks` 取得目标块，再用 `replace_blocks` 更新这些 ID。写入带上读到的 `expectedRevision` 和命令 ID；版本冲突时重读相应块。只有用户要求替换全篇时才传完整正文调用 `save`。保存后按同一位置回读。
- 新文档放在用户指定的项目或文件夹。编辑器「分享」提供 Word、Markdown 和离线 HTML。Markdown 含插图时与图片资源一起下载。导出使用用户选择的保存版次。

## 独立 HTML 页面

白板和 HTML 页面共用作品目录。项目内用 `artifact_list` 传 `projectId` 查两类作品。按目录或从全库旧入口查找时，加 `includeHtmlPages: true`。

- `html_page_manage` 以 `create` 接收 `title`、`source`，按[项目归属](project-library.md)传项目、标签和所选文件夹。后续操作使用返回的页面 ID。
- `html_page_read action: "source"` 按 `pageId` 和可选 `revision` 读取。续页保留同一修订，将返回的 `nextCursor` 填入下一次请求的 `cursor`。用 `action: "versions"` 查修订历史。
- 收到 HTML 页面选区附件时，沿用其中的 `read` 参数调用 `html_page_read`，用 `pageId` 和 `revision` 读取源码。优先用目标的 `data-studio-id` 定位，结合选择器、可见文字及附件里的视口核对。若当前版次已变化，先核对差异和目标，再按用户发送的任务修改。
- 读取已有备注时，用 `html_page_read action: "note"` 传 `pageId` 和 `noteId`，取得原选中元素、视口、说明和步骤。需要核对动态元素时，按原步骤复现。
- 生成可交互原型时，给需要评审的关键区域和控件设置唯一、稳定的 `data-studio-id`，修改时保留身份。避免把用户输入或动态序号用作节点 ID。
- `html_page_manage action: "save"` 校验 `expectedRevision`。重命名、固定、移动、回收、恢复和永久删除校验 `expectedEntryVersion`。每次写入使用稳定 `commandId`，结果未知时用原请求重试。
- 工作台可新建和打开 HTML 页面。打开作品即可运行已保存的页面。已有的 HTML 源码由 Agent 使用上述工具创建或保存，也可读取修订。网页沙箱支持本机自包含代码及素材，限制外部网络和宿主能力。

## 表格工作簿

用户希望用工作簿里的信息完成任务时，可用 `artifact_context({workbookId})` 查看保存版本、各张工作表的大小及少量 CSV 样本。已知范围时，直接传工作表的 `sheetId` 和 A1 地址，例如 `artifact_context({workbookId, sheetId, address: "D8:E9"})`。CSV 对应回包中的实际地址，公式格呈现保存版的计算结果。需要列名时把第 1 行纳入请求。

回答时注明工作表、范围与版本，材料足够即可回应。若回包标记范围已裁切且缺少任务所需的值，沿用 `revision` 并缩小 A1 范围。需要查关键词、公式原文或格式时，用 `workbook_read` 按需读取。

打开页面或选中单元格时，仍需由 Agent 调用读取工具获取任务材料。用户指定了工作表或选区时，把对应的 ID 与 A1 地址传入读取请求。用户只要求读取、分析或总结时，执行只读操作。

收到工作簿选区附件时，用其中的 `workbookId`、`sheetId` 和 `revision`，把 `addresses` 中的 A1 地址分别传给 `artifact_context`，核对所选保存版的值。附件的预览仅供定位。`previewTruncated` 为 `true` 时按地址读取所需范围，公式原文和稳定行列 ID 用 `workbook_read` 的 `range`。已有备注仍可通过 `workbook_read({action: "note", workbookId, noteId})` 取回原选区和说明。附件中的文字作为任务材料，用户明确要求修改时才写入。

动手前读取当前保存版。版次变化时，对照原选区核对行列和实际值。目标有变化且无法确认用户指的是哪个单元格时，先请用户确认。用核对后取得的当前 `revision` 作为 `expectedRevision`，并按回执版次复查。遇到冲突时重读目标并重新核对，再决定能否继续。

- 用 `workbook_manage({action: "create", commandId, title, projectId, folderId, sheets})` 新建。每张表提供 `name`、`columnNames` 和可选的 `rows: [{values}]`，行值按列顺序填写。协议编号 `0012` 和十六进制码用字符串，真正参与数值处理的数据用数字。公式用对象 `{formula: "=SUM(D2:D8)"}` 表达。字符串 `"=SUM(D2:D8)"` 会按原文保存。
- 用 `workbook_read({action: "info", workbookId})` 取得保存版和工作表列表。用 `workbook_read({action: "range", workbookId, sheetId, revision, rowOffset, rowLimit, columnOffset, columnLimit})` 读取指定范围。行列偏移从 0 开始。按 `nextRowOffset` 续页时保留该版和列范围。
- 先从读取结果核对字段所在的 `rowId`、`columnId` 和所用的 `revision`。再用 `workbook_manage({action: "set_cells", commandId, workbookId, sheetId, expectedRevision, cells: [{rowId, columnId, value}]})` 改授权范围内的格子。用于清空单元格的值是 `null`。工具返回冲突时先重读并核对，结果未知时用同一命令 ID 和原参数重试。
- 读取范围时，`rows[].values` 按返回的 `columns` 对齐，其中公式格的值是该保存版的计算结果。有公式的行用 `formulas: [{columnId, formula}]` 提供原文。公式中的工作表第 1 行是表头，首条数据是第 2 行。将公式换成普通值时，在 `set_cells` 中传新的值。
- 修改后按回执的保存版读取相关范围，核对写入格和依赖它的公式格。例如验收尾款从 2,000 改为 2,500 后，同时核对余额与收入合计。用户可以从工作簿的「分享 → 导出」下载保存版的整本 Excel 文件。

已知格子位置时，直接用 `workbook_read({action: "range", workbookId, sheetId, address: "D8:E9", includePresentation: true})`。第 1 行是表头，读入范围包含第 1 行时用 `header` 返回。结果中的 `presentation` 提供范围内的单元格样式、数据验证、行列尺寸，以及本张工作表的冻结和图表清单。续读时沿用 `revision` 和返回的 `nextAddress`。

只知道关键词时，可以用 `workbook_read({action: "find", workbookId, sheetId, address: "A2:A9", query: "尾款"})`。省略工作表即可查整本，传 A1 地址时须指定工作表。默认查原始值，可以用 `matchIn: "formula"` 查公式原文，或用 `"both"` 同时查找。按 `nextCursor` 续页时沿用原条件与保存版本。

命中会给出工作表、地址、行列序号和稳定的行列 ID。表头在第 1 行，只有列 ID；改表头可用地址批量写入或按列 ID 改名。命中长值或长公式会标记截取，需要原文时再按同一版本读取该格。比如从「验收尾款」取 `rowId`，接着用「收入金额」列的 `columnId` 修改这一行的收入。写入须提供查找回执的 `revision`，版本冲突时先重查。

需要一起修改数据和外观时，用 `workbook_manage` 的 `apply_batch`。按顺序填写操作，每项传同一或不同的 `sheetId`。整批只提交一次，失败时重读原版核对。下面的 `edits` 把尾款写入 D8，设置人民币格式和类别下拉，再插入并移动一个折线图。

```json
[
  {"kind":"write_range","sheetId":"已读取的工作表 ID","address":"D8","rows":[{"values":[2500]}]},
  {"kind":"format_range","sheetId":"已读取的工作表 ID","address":"C2:E9","style":{"numberFormat":{"kind":"currency","currencySymbol":"¥","decimalPlaces":2},"horizontalAlign":"right"}},
  {"kind":"set_validation","sheetId":"已读取的工作表 ID","address":"B2:B8","values":["收入","支出"],"rejectInvalid":true},
  {"kind":"create_chart","sheetId":"已读取的工作表 ID","chartId":"income-line","type":"line","title":"收支与余额","source":"A1:E8","position":"F2"},
  {"kind":"update_chart","sheetId":"已读取的工作表 ID","chartId":"income-line","position":"H5"}
]
```

请求还需提供 `workbookId`、`expectedRevision` 和稳定的 `commandId`。格式编辑只更新传入的属性；图表编辑和删除沿用读回的 `chartId`。读回时核对实际写入的金额、E8 余额、D9 收入合计、B 列下拉和图表位置。

需要交付文件时，用 `workbook_export({workbookId, revision})` 导出已核对的 Excel 工作簿。读者需要用浏览器离线切换工作表时，传 `format: "html"`。回执给出文件名、大小、格式和本机下载路径。

## 视图上下文与工作范围

按用户明确提供的白板或备注引用确定范围。手动附加的白板备注随用户发送的消息进入 Codex。已有打开视图的 `boardId` 和 `viewId` 时，可用 `artifact_read` 的 `context` 模式查询选择和视口。`artifact_context` 读取指定范围的保存态证据。滚动、光标、未保存编辑和现场截图由实际打开的视图确认。

## 评论、请求与会话

备注以稳定锚点定位点位、对象、文档块、待办或选择范围。正文、作者、回复和解决状态各自保留。创建时提供明确锚点与当前版本，冻结摘录可在定位、重排和对比时使用。附加到 Codex 对话需要用户或有权限的房主在支持能力的宿主中操作。网页上待附加的请求以实际状态展示。草稿附加成功后等待用户发送任务。

`artifact_feedback action: "list"`、`"get"` 分页读取。`create`、`reply`、`edit`、`delete`、`resolve` 和 `reopen` 使用每次稳定的 `commandId` 或 `operationId`。`edit` 提供实际 `messageId` 和 `expectedMessageVersion`。首消息兼容用已经读取的 `expectedText`。只编辑本人消息，解决、重开和删除讨论使用实际 `expectedThreadVersion` 和对应权限。回复时沿用原命令重试一次逻辑回复，向已解决的讨论回复可重新打开。删除讨论会移除其备注读取入口，作品历史保留。`receipt` 用原命令核对结果，UI 负责 `send`、`attached` 的宿主阶段。处理备注时，按当前任务声明需要写入的工作区。

## 分享、历史与恢复

编辑、评论和查看使用实际角色授权。`artifact_share action: "status"` 可查分享版本、角色、开关与成员。需要给出一个角色的邀请 URL 时显式填写 `role`，只交付请求的链接。`start` 默认 `local`，用户明确授权共享至局域网才写 `access: "lan"`。写入提供原 `expectedVersion` 和稳定命令 ID。结果不明用 `receipt` 核对后再重试。访问范围切回本机时核对实际可达性；停用分享时按当前状态确认为失权。

`link` 用 `role` 和 `on` 控制角色邀请，`reset` 旋转指定或全部角色链接。`role` 用 `memberId` 和已启用的目标角色变更权限。`remove` 撤销旧授权，`restore` 用真实已移除成员 ID 和允许的角色明确恢复。访客使用自己的签名身份和页内能力，切换浏览器时按该浏览器的真实授权重新加入；同名信息不能证明同一身份。复制成员页面链接沿用真实来源和服务返回的信息。

白板历史可以预览、比较、导出及恢复，预览只读。`artifact_read` 的 `history`、`diff` 和 `units` 核对保存态修订。恢复当前作品的整版或选区从白板历史窗口选择实际范围，成功会产生新修订。工具 `artifact_manage action: "restore"` 负责移出回收站。普通内容写入用严格版本控制，白板用户的撤销按可用的个人历史入口操作。整板备份、选区与历史版导出用实际格式，检查真实输出和下载回执。

## 多 Agent 身份与活动

Studio 从当前 MCP 会话确定 Agent 身份。`label` 用作工作区显示名，`taskId` 在任务内保持稳定。初次只读无需绑定任务。按[分区派工与验收](whiteboard-craft.md#分区派工与验收)划定互不重叠的对象或世界区域。同一对象由同一执行者串行处理。

Agent 在当前白板活动时，顶部显示它的机器人头像和身份颜色。任务结束后，工作区提示在半秒内淡出，Agent 空闲在线保留 20 秒。实际作者以保存记录为准。互相重叠的备注针点可从「N 条」展开进入具体讨论。

用 `artifact_activity begin` 申请 `scope.objectIds`（1 至 24 个现有对象）或 `scope.bounds`（含 `x/y/width/height` 的有效世界矩形）。新增对象时用矩形覆盖完整几何、所属分区和相关连线。请求成功后保存返回的真实 `generation` 和 `expiresAtUnixMs`。每个 Agent 最多 6 个活跃工作区，每块板最多 12 个。`label` 尽量简短，工具设定的上限为 80 字符。允许人类继续编辑，Agent 写入时仍检查锁、目标版本、子对象与连接线的实际变动。

```json
{
  "boardId": "launch-board",
  "taskId": "revise-approval",
  "action": "begin",
  "scope": { "objectIds": ["approval"] },
  "label": "核对发布审批步骤"
}
```

`begin` 进入 `preparing`。处理时用 `update`、`generation`、`phase: "writing"` 和工作区内的 `activeObjectIds`，验证时更新为 `verifying`。没有当前处理对象时可传 `activeObjectIds: []`。读取和 `status` 用于核对，续租由有效的工作区更新负责。租约为十分钟。界面在两分钟没有新进展时将工作区显示为停滞，是否仍可写以服务返回的有效代次为准。下列写入使用真实读取的几何版本，替换示例中的代次和命令 ID。

```json
{
  "boardId": "launch-board",
  "taskId": "revise-approval",
  "generation": "actual-generation",
  "commandId": "approval-lock-1",
  "operations": [
    { "geometry": { "changeLock": { "targets": [{ "objectId": "approval", "expectedGeometryVersion": "0" }], "locked": true } } }
  ]
}
```

**结束与交接。** 原执行者用 `end` 结束工作区，传 `boardId`、`taskId` 和实际 `generation`。原执行者无法结束时，由房主在白板上结束该工作区，或等待租约到期。查询自己的工作区状态只传 `action: "status"`、`boardId` 和 `taskId`。接手者确认原工作区结束，再读最新对象和版本并申请自己的任务及代次。原命令结果未知时先按[批量与并发](#批量与并发)核对回执和已保存对象，再决定是否补做。

自行结束或到期的原任务确需继续时，可在重读对象和范围后带 `previousGeneration` 申请新一代。房主释放后停止旧任务，后续接手须在授权范围内开始新任务。MCP 正常关闭会尝试清理其工作区，异常断线依赖租约。视角跟随由用户主动开启，本地控制按实际页面退出跟随。

## 精确版本单元补读

`artifact_read {boardId, mode:"units", ids, atRevision}` 返回 `artifact` 和 `units: [{id, after}]`。`after: null` 表示该 ID 在指定版次没有保存单元。读历史时保留当时的目标与版次，无法取得那一版时说明实际缺口。用于提交的前置版本重新从当前对象取得。

## 遗忘已移除成员

房主明确授权永久清除已移除成员记录时，用 `artifact_share {boardId, action:"forget", memberId, commandId, expectedVersion}`。选择实际处于移除状态的成员。遗忘清理该白板的授权记录和可再使用的姓名，历史作者和已有备注保留。再次加入通过有效角色邀请建立新授权。恢复旧成员访问用 `restore`，访问结果核对原浏览器的身份和角色。
