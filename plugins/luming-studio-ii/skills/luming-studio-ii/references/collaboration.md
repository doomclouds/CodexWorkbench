# 白板协作与写入回执

## 批量与并发

先核实目标几何、正文与版本，分开几何、正文和目录操作。更新几何沿用已保存的其他属性，修改源码保留几何与状态。新对象、复制对象和附件均保留各自身份，在同组复制时核对相互关系。删除前查清分区子项、组成员和连接线的级联影响，并为实际写入覆盖完整工作范围。

`artifact_apply.operations` 每批 1 至 60 项，按给定顺序原子处理。几何对象目标携实际 `expectedGeometryVersion`，内容携 `expectedPayloadVersion`。样式和层级等另有必要前置值时沿用实际字段。每个操作只使用它拥有的一种输入分支。具体形状和负载见[白板对象格式](whiteboard-format.md)。

以 `receipt.applied.boardRevision` 确认已保存版次。收到 `detailsOmitted: true` 时，回执精简了对象或正文细节。按本次变更的目标 ID 回读该版次，核对整批结果。

失联时先用 `artifact_receipt` 查询，不传 `mode`，把原 `artifact_apply` 的 `boardId`、`taskId`、`generation`、`commandId` 和 `operations` 原样传入。查询只核对已提交的写入，同一连接结束工作区后也可以读回原回执。收到 `COMMIT_RESULT_UNKNOWN` 时核对实际对象状态和授权，再决定是否重送。冲突时保留意图，重读并比较当前值，重新声明需要修改的范围和版本。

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

## 分享、历史与恢复

编辑、评论和查看使用实际角色授权。`artifact_share action: "status"` 可查分享版本、角色、开关与成员。需要给出一个角色的邀请 URL 时显式填写 `role`，只交付请求的链接。`start` 默认 `local`，用户明确授权共享至局域网才写 `access: "lan"`。写入提供原 `expectedVersion` 和稳定命令 ID。结果不明用 `receipt` 核对后再重试。访问范围切回本机时核对实际可达性；停用分享时按当前状态确认为失权。

`link` 用 `role` 和 `on` 控制角色邀请，`reset` 旋转指定或全部角色链接。`role` 用 `memberId` 和已启用的目标角色变更权限。`remove` 撤销旧授权，`restore` 用真实已移除成员 ID 和允许的角色明确恢复。访客使用自己的签名身份和页内能力，切换浏览器时按该浏览器的真实授权重新加入；同名信息不能证明同一身份。复制成员页面链接沿用真实来源和服务返回的信息。

白板历史可以预览、比较、导出及恢复，预览只读。`artifact_read` 的 `history`、`diff` 和 `units` 核对保存态修订。恢复当前作品的整版或选区从白板历史窗口选择实际范围，成功会产生新修订。工具 `artifact_manage action: "restore"` 负责移出回收站。普通内容写入用严格版本控制，白板用户的撤销按可用的个人历史入口操作。整板备份、选区与历史版导出用实际格式，检查真实输出和下载回执。

## 遗忘已移除成员

房主明确授权永久清除已移除成员记录时，用 `artifact_share {boardId, action:"forget", memberId, commandId, expectedVersion}`。选择实际处于移除状态的成员。遗忘清理该白板的授权记录和可再使用的姓名，历史作者和已有备注保留。再次加入通过有效角色邀请建立新授权。恢复旧成员访问用 `restore`，访问结果核对原浏览器的身份和角色。
