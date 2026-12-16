# 在白板上共同发散或直接编辑

要新板时，按指定的 Studio 项目和目录保存，项目根省略 `folderId`。只知道宿主项目或要为多件作品选目录时，先核对[项目与目录](project-library.md)。有明确归类时复用项目标签 `tagIds`。用 `artifact_manage({action:"create", title, commandId, projectId, folderId})` 创建，取 `artifact.id` 作 `boardId`。在新板上为各选项创建独立可编辑的对象，写明差异、代价和分歧，保留原定稿。无需冻结备注。

1. 改已有对象先用 `artifact_read({mode:"objects", boardId, ids})` 核对原文与版本。新建时先选不重叠的位置。
2. `artifact_activity({action:"begin", boardId, taskId, scope:{bounds:{x:0,y:0,width:1200,height:480}}})`。矩形应覆盖本次新增对象。只编辑已有对象时可用 `scope:{objectIds}`。
3. 把返回的 `generation` 传给 `artifact_apply({boardId, taskId, generation, commandId, operations})`。以下是 `operations` 中的一项，每个选项对应一个操作，按实际内容换 ID、标签、位置和文字。

```js
{geometry:{create:{
  object:{objectId, kind:"shape", label, geometry:{x:40,y:40,width:300,height:180}, shape:{outline:"rounded"}},
  initialPayload:{text:{text:"方案、收益与代价"}}
}}}
```

4. 按 `receipt.applied.boardRevision` 作 `atRevision`，用 `artifact_read({boardId, mode:"objects", ids, atRevision})` 核对 `missingIds`、`items[].object` 和 `items[].payload`，确保各项内容、位置和可编辑对象都已保存。失联先把原提交参数原样传给 `artifact_receipt`。结束时 `artifact_activity({action:"end", boardId, taskId, generation})`。

新建分区先命名，按[分区标题检查](whiteboard-craft.md#分区标题检查)核对已授权范围。复杂对象与连线见[对象格式](whiteboard-format.md)。专业图解先读[样式规则](appearance.md#新建专业-svg-图解的默认样式)，成套图解先列[图组与阅读顺序](whiteboard-craft.md#章节图组与组内顺序)。多人协作见[工作区](collaboration.md#多-agent-身份与活动)。
