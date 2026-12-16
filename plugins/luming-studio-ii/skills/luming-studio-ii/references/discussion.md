# 读取或解决白板讨论

只有板 ID 时先用 `artifact_feedback({action:"list", boardId})` 按页定位。已有 `threadId` 时，解决讨论只需三次 `artifact_feedback`。无需登记工作区、发回复或改画布。

1. `{action:"get", boardId, threadId}` 核对 `thread.first`、`thread.anchor` 和 `thread.status`。只读或已解决就停。要解决时确认 `canWrite` 和 `thread.canResolve`。
2. `{action:"resolve", boardId, threadId, expectedThreadVersion:thread.version, operationId}`。用本次独立的操作 ID。失联后用 `{action:"receipt", boardId, operationId}` 查原操作，`notRecorded` 不能证明成功。
3. 再 `get` 同一线程。核对 `thread.status` 为 `FEEDBACK_THREAD_STATUS_RESOLVED`、`thread.version` 与回执 `threadVersion` 一致，原消息和锚点不变。

重开用 `reopen`，删除用 `delete`，都需用户授权、对应权限和线程版本。`reply` 带 `text`，可能重开已解决的讨论。`edit` 仅改自己的消息，提供 `messageId`、`expectedMessageVersion` 和 `text`。旧调用若传了 `expectedText`，重试时原文可能已改变，先用原 `operationId` 查回执。删除后备注入口消失，作品历史保留。
