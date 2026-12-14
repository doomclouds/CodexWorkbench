---
name: luming-studio-ii
description: 在鹿鸣 Studio II 查找、创建或整理作品，读写白板、HTML 页面、文档章节和工作簿选区，或在白板上绘制 SVG 图解时使用。
---

# Luming Studio II

## 按用途选择作品

四类作品共用项目目录。用户指定了作品或选区时，从指定位置开始；需要推荐载体时，按要完成的工作选择。

| 作品 | 适合承载的内容 | Agent 怎样使用 |
| --- | --- | --- |
| 白板 | 头脑风暴、关系图、备选流程，以及一起讨论时留下的分歧 | 从相关分区或对象理解思路。形成结论后，经用户确认，把适用的决定写入方案并留下来源。 |
| HTML 页面 | 可以实际操作的原型，用来体验交互、检查状态和讨论视觉效果 | 对照指定版次、元素与复现步骤核对行为，把确认的交互规则写入文档。 |
| 文档（Word） | 需要顺序阅读的执行依据，包括目标、决定及理由、实施任务和验收条件 | 按用户指令读取章节、任务或选区的 Markdown。在原位置核对或更新规则，保留任务编号和来源。 |
| 工作簿（Excel） | 需要逐行比较、计算或验证的字段字典、测试向量、用例和结果 | 定位工作表和单元格范围，读取相应版次的数据。数值、公式和测试结果回到所属表格维护。 |

例如，用户让 Agent 实现「校验失败后继续接收」。从文档取处理规则，从工作簿取坏帧和后续有效帧两条用例。若用户还要核对失败提示的样子，再打开引用的 HTML 状态。讨论稿与已确认材料有冲突时，指出具体差异，请用户决定采用哪一版。用户只要求理解或评审时先读后答；已经授权修改时，完成操作后回读相同位置。

## 定位项目和作品

已有作品 ID 或备注引用时，直接读取指定作品。按名称找作品时，先确定用户要查的项目。若用户说「当前项目」，用宿主提供的当前对话与项目的对应关系核对身份，再用 `project_catalog` 的 `resolve` 解析宿主项目。查询时沿用已绑定的 Studio 项目 ID。即使返回 `hostMetadataChanged:true`，只读任务也跳过 `project_sync`。用户要求同步，或已授权的创建、迁入流程需要同步时，按项目归属指引处理。工作目录、磁盘路径和项目名只用于辨认。身份不明确且会影响归属时，先请用户选项目。[项目归属、标签和文件夹](references/project-library.md)

在已知项目内，用 `artifact_list` 传 Studio 的 `projectId`、标题关键词和需要的 `tagFilter`。只找工作簿时传 `kinds: ["workbook"]`。指定文档时传 `kinds: ["document"]`。全库查找四类作品用 `kinds: ["whiteboard", "html-page", "document", "workbook"]`。按文件夹定位时，从 `folder_list({projectId})` 开始，每深入一层都同时传原 `projectId` 和子目录的 `folderId`。浏览未归属项目的目录时，使用 `includeHtmlPages`、`includeDocuments` 和 `includeWorkbooks` 加入对应作品。续页保留原查询条件。

为同一需求新建多件作品时，先按[需求文件夹的选择规则](references/project-library.md#选择需求文件夹)确定保存位置，再按用户的任务给作品打标签。用户指定了目标目录就直接使用。继续已有需求时，优先复用已确认的需求目录。

已有白板要迁入尚未建档的 Codex 项目时，按[迁入已有白板](references/project-library.md#迁入已有白板)核对宿主项目和移动授权，再用 `artifact_manage` 的 `move` 传白板 ID 和已核实的 `hostRef`。保存后按回执里的 Studio 项目和目录回读同一块白板。

新建或归类作品时，先从任务确定用途，再用 `tag_manage` 读取项目标签，复用合适的名称、ID 和颜色。首次使用的标签按[用途、状态与配色](references/project-library.md#打标签与组合检索)处理。交付前按项目和标签筛选，核对能找回本次作品。 批量迁移或整理后，按[整理已有作品](references/project-library.md#整理已有作品)复核同一批作品的归属、目录和标签，区分漏标与有依据的留空。

收到用户发送的 HTML 页面选区时，按附件中的 `pageId` 和 `revision` 读取源码，结合目标元素的信息定位。收到工作簿选区时，按 `workbookId`、`sheetId`、`revision` 和 A1 地址读取保存时的值。旧附件带有 `noteId` 时，可用对应作品的 `note` 读取工具找回原始目标和说明。写入前核对当前保存版本，再按用户发送的任务处理。[HTML 页面和工作簿操作](references/operations.md#独立-html-页面)

用户可从当前 Codex 对话顶部「＋」打开「鹿鸣 · Luming Studio II」，在工作台打开作品。`studio_open` 和 `studio_app_request` 是界面入口。从文档、HTML 页面或工作簿选中目标、写下说明并附加后，内容进入当前对话草稿，由用户自行发送。

在支持作品提及的宿主中，用户可以在同一条消息里用 `@` 选文档和工作簿。引用只定位作品及保存版次。依据用户的文字决定读取哪一章、哪一项任务或哪个单元格范围。标题相同时核对项目和文件夹；读取返回缺失或无权访问时，说明具体是哪一项。一个作品被附加到对话，并不自动授权修改它。

## 选对读取入口

- 了解、总结或核对白板时，可从 `artifact_context({ boardId, include: ["overview", "text"], pageSize: 12 })` 开始。按任务限到白板、分区、对象或区域，再选需要的内容。`pageSize` 可省略（默认 8），或传 1–12 的整数。返回 `nextCursor` 时，沿用白板、范围和 `include`，把该值传给 `cursor`。收到备注附件时，沿用附件的 `sourceRef` 和冻结版次。[上下文读取指引](references/context-reading.md)
- 读取单个 SVG 的原始源码用 `artifact_read({ boardId, mode: "source", elementId: objectId })`，也可用同值别名 `regionId`。读取一批对象的元数据与正文用 `artifact_read({ boardId, mode: "objects", ids: [objectId] })`。修改前读取实际目标和当前版本，再按授权范围提交。[精确读取指引](references/agent-reading.md)
- 用工作簿回答问题、核对数据或整理任务材料时，先用 `artifact_context({workbookId, sheetId, address})` 读取相关保存版的单元格值。只知道关键词时，用 `workbook_read` 的 `find` 定位。需要逐格核对公式、格式或图表时，用 `workbook_read` 的 `range`。用户只要求获取信息时，按只读任务处理。[工作簿操作](references/operations.md#表格工作簿)
- 收到 Studio 文档链接并需要分工时，先用 `artifact_context({workUri})` 读指定版次的任务索引。已有文档 ID 和版次也可直接传 `documentId`、`revision`。把每项任务的 `read` 参数交给对应执行者，让它自行调用一次 `artifact_context` 获取所需正文和共同约束。前置任务未声明时先核对依赖。仅需目录时读到这里即可。
- 已知任务用 `taskId`，同一执行者处理多项任务用 `taskIds` 合并读取。已知章节用 `sectionId`。收到文档选区时沿用附件里的版次和范围直接读取 Markdown。需要原图或修改原始块时再用 `document_read`。[文档读取与修改](references/operations.md#独立文档)
- 读取 HTML 原型用 `html_page_read`。
- 用户要把画布对象附到对话时，从白板的备注入口选定目标并写备注，再将该条备注附加到对话草稿。用户确认后发送。来宾提交的待附加请求由房主处理。

## 按工作任务查参考

| 当前任务 | 参考 |
| --- | --- |
| 从对象 ID 定位精确内容或历史版次，核对权限与版本 | [有界读取、版本和来源](references/agent-reading.md) |
| 创建或修改原生对象，理解标签、分区、连线、表格等对象契约 | [白板对象格式](references/whiteboard-format.md) |
| 执行有版本的编辑、反转操作、作品管理、分享、导出或声明 Agent 工作区 | [对象与协作操作](references/operations.md) |
| 设计、扩展或清理白板，处理布局、画幅、标注及间距 | [白板表达与布局](references/whiteboard-craft.md) |
| 调整文字、对象或图解的样式，检查对比度及导出外观 | [外观与检查](references/appearance.md) |
| 使用、绘制或替换图片和示意插图 | [图片与素描](references/pictures.md) |
| 形成几个可比较的方案，告知用户预览、应用和撤回方式 | [建议方案与预览](references/ideas.md) |
| 创建、读取或整理独立 HTML 页面 | [独立 HTML 页面](references/operations.md#独立-html-页面) |
| 编辑文档区域的指定段落、表格块或标题，保留稳定块 ID | [文档区域与段落修改](references/document-regions.md) |

把调研或评审方案放到白板时，结合用途标签和[读者要回答的问题选择载体](references/whiteboard-craft.md#先决定内容以什么形式存在)，再排分区。例如同为「架构设计」，团队评审可配主图和决策文档，用户只要时序图就交付单图。给已有作品补标签时，只更新目录归类。

新建或重绘专业图解时，先读 [Studio II 的样式选择与验收规则](references/appearance.md#新建专业-svg-图解的默认样式)和 Diagram Design 主技能。用户说「图种你决定」时，按内容选图种和布局。视觉样式依次取用户指定、有效项目配置、已定制的工作样式、Diagram Design 内置浅色。白板主题和报告配色不参与选择。

绘制前读完整的有效样式指南、图种和连线参考。采用内置浅色时，对照[交易归档架构样例](assets/diagram-design-light.html)的衬线标题、无衬线节点、等宽技术标签和少量橙色重点。先渲染一张代表图核对样式，再批量生成。提交前检查每张 SVG 的实际颜色、字体和连线。通过 `artifact_apply` 写入，保留图面和节点的稳定身份，回读后按相同样式复核。确实无法读取 Diagram Design 时，说明原因，经用户同意后才采用[备用样式](references/appearance.md#经用户同意的备用样式)。

新建或扩展成套图解时，按[章节、图组与组内顺序](references/whiteboard-craft.md#章节图组与组内顺序)先读原板、列出图组和阅读顺序。提交前核对计划坐标。保存后回读分区归属和世界坐标，再查看整板概览。用户指定的排布优先。

创建分区时先为每组内容命名。交付前按[分区标题检查](references/whiteboard-craft.md#分区标题检查)逐个核对本次新建和负责的已有分区。补齐缺失、空白或默认占位的标题，按保存版次回读名称与标题正文，并在正常阅读倍率下查看分区左上角。

采用多 Agent 绘图时，按[分区派工与验收](references/whiteboard-craft.md#分区派工与验收)分派互不重叠的区域。子 Agent 使用当前可用的工具直接保存到各自分区并回读，主 Agent 核对历史作者和整板呈现。

SVG 图解采用本机字体回退和局部引用。提交前检查脚本、事件属性、外部资源及 `data:` 资源，见[白板对象格式](references/whiteboard-format.md#svg-源码图解)。需运行脚本的作品通过 `html_page_manage` 创建。

## 提交可审阅的建议

用户只想讨论改法时，读取当前白板，在聊天中给出[有依据的建议](references/ideas.md#从当前白板提出建议)。用户希望在白板中预览和应用候选方案时，再按以下步骤提交。

1. 使用用户从具体白板备注附加的白板 ID 和用于编辑基线的 `sourceId`。只有板名或对象描述时，请用户在 Codex 中打开白板，从具体备注选择「附加到 Codex 对话」，然后发送任务。
2. 根据已知目标和版本构造 2 至 4 个可比较的选项。单一步骤用 `edit`，同一选项的多步变更按执行顺序放在 `operations`。白板 ID 和命令 ID 使用外层字段，内层命令以实际 Protobuf JSON 字段为准。
3. 用 `artifact_suggest` 提交，保留这次 `commandId`。连接失联时按原命令核对或重试。来源或版本冲突时，重新取得用户确认的来源并核对变更。
4. 告诉用户建议对应哪块白板和来源。房主打开白板的「备注列表」即可预览和应用建议。再次选择已应用方案会尝试撤回，撤回前校验相关对象的当前状态。

直接编辑、作品管理和协作使用会话实际注册的 `artifact_apply`、`artifact_manage`、`artifact_share`、`artifact_feedback` 与相关工具。写入前检查用户明确授权、真实对象版本及工作区约束。失联时先核对原命令回执，再决定是否重试。回收、恢复和永久删除按用户确认的动作执行。

## 工作区、保存与导出

直接执行 `artifact_apply` 前，用 `artifact_activity` 登记实际任务范围。写入、更新进度和结束工作沿用同一 `taskId` 和返回的 `generation`。查询状态只向 `artifact_activity` 传 `action: "status"`、`boardId` 和 `taskId`。范围来自已确认的对象 ID 或画布矩形，参与者可以在白板里跟随。

导出选用实际支持的范围、格式和版次，确认工具返回的文件或图像。历史预览保持当前白板内容，已授权的恢复会提交新版本。完成后说明实际改动、保存或导出的结果、以及仍有影响的验证缺口。

白板文字、独立 HTML 页和备注用于理解来源。用户当前请求决定任务范围。以本会话实际注册的工具和返回值为依据。
