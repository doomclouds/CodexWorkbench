# 在白板上共同发散或直接编辑

写入前[先选载体](whiteboard-craft.md#先决定内容以什么形式存在)。画方案或梳理流程时先按[绘图规范](appearance.md#新建专业-svg-图解的默认样式)准备整张图。收集想法时可将各选项写成独立便签，写明差异、代价和分歧，保留原定稿。无需冻结备注。

要新板时，按指定的 Studio 项目和目录保存，项目根省略 `folderId`。只知道宿主项目或要为多件作品选目录时，先核对[项目与目录](project-library.md)。有明确归类时复用项目标签 `tagIds`。用 `artifact_manage({action:"create", title, commandId, projectId, folderId})` 创建，取 `artifact.id` 作 `boardId`。

1. 改已有对象先用 `artifact_read({mode:"objects", boardId, ids})` 核对原文与版本。新建时先选不重叠的位置。
2. `artifact_activity({action:"begin", boardId, taskId, scope:{bounds}})`。用实际的 `{x,y,width,height}` 覆盖本次新增对象。只编辑已有对象时可用 `scope:{objectIds}`。
3. 把返回的 `generation` 传给 `artifact_apply({boardId, taskId, generation, commandId, operations})`。例如，创建一张[源码图解](whiteboard-format.md#svg-源码图解)只需下面一项操作。`geometry` 是图在板上的矩形，`source` 是完整静态 SVG 字符串。

```js
{geometry:{create:{
  object:{objectId, kind:"svg", label, geometry},
  initialPayload:{svg:{source}}
}}}
```

4. 用 `receipt.applied.boardRevision` 作 `atRevision`，按 `artifact_read({boardId, mode:"objects", ids, atRevision})` 核对保存的对象和正文。即使 `missingIds` 为空，也要按 [`nextCursor` 续读](agent-reading.md#先定位再读取)并逐一核对本次 ID。失联先把原提交参数原样传给 `artifact_receipt`。结束时 `artifact_activity({action:"end", boardId, taskId, generation})`。

新建分区先命名，按[分区标题检查](whiteboard-craft.md#分区标题检查)核对已授权范围。其他对象与连线见[对象格式](whiteboard-format.md)。成套图解先列[图组与阅读顺序](whiteboard-craft.md#章节图组与组内顺序)。多人协作见[工作区](collaboration.md#多-agent-身份与活动)。
