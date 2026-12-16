# 文档任务与跨作品依据

已知任务直接用 `artifact_context({documentId, revision, taskId})`。正文和共同约束在 `content` 的 Markdown 中，`blockIds` 列出实际读取的块。`revision` 是本次所读版次，即使 `headRevision` 更新也保留原版。

## 只读所需部分

- 用户给选区就把附件里的 `read` 传给 `artifact_context`。章节用 `sectionId`，指定块用 `blockIds`。文字选区保留 `startBlockId`、`endBlockId` 和对应的 UTF-16 偏移 `startOffset`、`endOffset`。
- 只有作品链接时先用 `artifact_context({workUri})` 取索引，也可传 `{documentId, revision}`。按 `tasks[].dependsOn` 排序，空数组表示明确无前置，未声明时先核对依赖。让各执行者把自己的 `tasks[].read` 原样传给 `artifact_context`。简表按 `indexNotice` 补读。没有任务时从目录选章节或块。
- 同一会话可传 `{documentId, revision, taskIds: ["T1", "T2"]}`，共用块只返回一次。`taskBlocks` 标明各任务对应的块。需要继续读时，只把自己完整读过的同版正文块通过 `knownBlocks: {documentId, revision, blockIds}` 传入。`skippedBlockIds` 列出本次跳过的块。选区片段、未取得的依据和其他会话读过的内容都不能算作已读。超过单次限制时按同版次分批读取。
- 需要图源时将 `media` 中对应的参数传给 `document_read`，也可用图旁的块 ID 和返回的保存版次。用 `{action: "image", documentId, revision, blockId}` 取单张 PNG 或 JPEG 原图，用 `{action: "svg", documentId, revision, blockId}` 取单张插图的 SVG。目录和任务正文只提供图注与定位信息。

## 任务正文过长

收到 `TOO_LARGE` 时先缩小到一个任务。如果关联内容合计仍过大，用 `document_read({action:"blocks", documentId, revision, blockIds:[taskId]})` 读任务块，再按 `relatedBlockIds` 逐块读同一版次。单个任务块本身超过限制时，字符偏移也无法读取它。说明缺失的任务和版次，别把索引当完整正文或自行改写原稿。新建长任务时，把目标和验收摘要留在任务块，将长说明拆成关联文本块。

## 核对外部依据

按正文或 `@` 引用中的作品 ID、版次和范围分别取证。工作簿引用块可在 Markdown 中带回保存版次、地址和 CSV。摘录完整且足够时直接引用，缺少必要数据时再精读。比如文档第 5 版引用工作簿第 2 版，取值用 `artifact_context({workbookId, revision:"2", sheetId, address:"D8:E9"})`。读返回的 CSV，检查地址与裁切。要公式原文见[单元格](cells.md)。引用[HTML 原型](html.md)时复现指定状态，白板用[冻结备注或选区](context-reading.md)。注明不同依据的位置和版次，冲突时列出差异，未确认的备选保留为备选。

## 写回已经确认的决定

1. 用 `document_read({action:"blocks", documentId, blockIds})` 取当前 `blocks` 和 `revision`。若与原引用不同，先核对差异。
2. 只改指定块的目标字段，保留原 `id`、类型、任务前置、验收条件、来源和关联块。用 `document_write({action:"replace_blocks", documentId, expectedRevision:revision, commandId, blocks})` 只提交这些完整块。
3. 按写回执的 `revision` 重读同一组块，核对决定、依赖和来源。只有明确替换全篇才用 `save`。

新建用 `document_write({action:"create", title, commandId, blocks, projectId, folderId})`，例如段落 `{id:"rule", kind:"text", markdown:"验收依据"}`。创建或替换任务块时，`dependsOn` 只填本文档的其他任务 ID，避免循环依赖。`acceptanceSummary` 可填写简短的验收条件，最多 240 个 UTF-16 单元。用 `relatedBlockIds` 关联执行该任务所需的共同约束、接口、图表和用例。前置关系只说明执行顺序，需要一并阅读的依据要明确关联。编辑器「分享」可按所选版次导出 Word、Markdown 或离线 HTML。含图的 Markdown 连同图片一起核对。
