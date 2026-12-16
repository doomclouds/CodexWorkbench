# 从冻结选区或备注提交候选

用附件的 `boardId` 和 **`sourceId`** 提交。有备注附件时可用 `artifact_context({sourceRef, include:["text","structure"]})` 补读冻结证据，`sourceRef` 和讨论 ID 都不能代替 `sourceId`。缺少或过期时，请用户在白板具体备注上选择「附加到 Codex 对话」并发送。不要改用直接编辑。

只改冻结范围内的已有对象。按附件核对对象 ID、类型、正文或几何版本。缺少原文时按冻结版次用 `artifact_read({boardId, mode:"objects", ids:[objectId], atRevision})`。观察说明问题，给出 2 至 4 个独立选项。

调用 `artifact_suggest({boardId, sourceId, commandId, observation, options})`。以下是 `options` 中**一项**的写法，替换为实际 ID 和冻结版本。

```js
{optionId:"handoff", label:"补充交接双方", edit:{content:{
  objectId, expectedPayloadVersion, text:{text:"交付方提交，验收方确认"}
}}}
```

单步用 `edit`，多步改用有序 `operations`，每步填 Protobuf JSON 的 `geometry` 或 `content`，内层省略白板和命令 ID。[完整示例与选择、撤回](ideas.md)

从 `suggestion` 取 `sourceId`、`options`、`proposalId` 和 `proposalVersion`。验证预览时按各项调用 `artifact_proposal({action:"preview", boardId, proposalId, optionId, expectedProposalVersion:suggestion.proposalVersion})`，检查 `changedObjects` 和 `removedObjectIds`。预览失败要说明。告知房主可在「备注列表」的「私人建议」卡片上预览和选择，到此停止。冻结选区可独立提交，不要假设存在对应的备注。
