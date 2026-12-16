# 对象与协作操作

## 从旧操作迁到 Studio

找到对应任务就按链接继续。打开界面时，在 Codex 对话顶部「＋」选择「鹿鸣 · Luming Studio II」。`studio_open` 和 `studio_app_request` 供 App 使用。独立网页和访客入口的附加、下载与当前对话能力以实际宿主为准。

- [找作品](find.md) · [项目、标签和文件夹](project-library.md)
- [直接编辑](board.md) · [对象格式](whiteboard-format.md) · [白板中的文档区域](document-regions.md)
- [专业 SVG 图解](appearance.md#新建专业-svg-图解的默认样式) · [布局与分区](whiteboard-craft.md) · [图片与插图](pictures.md)
- [分享与成员](collaboration.md#分享历史与恢复) · [工作区与交接](collaboration.md#多-agent-身份与活动)
- [读取历史与导出图像](agent-reading.md#取图) · [资源与整板备份](whiteboard-format.md#资源和备份)

## 画布工具快捷键

启用单键快捷方式时，`1` 选择，`2` 平移，`3` 文字，`4` 分区，`5` 便签，`6` 画笔，`7` 形状，`8` 贴纸，`9` 气泡备注。备注点选时可切换到其他工具或按 Esc 退出。输入、IME、组合键、菜单和角色权限优先。画笔可连续绘制，文档、表格、媒体等从各自的界面入口创建或编辑。

## 回收与永久删除

工作台可移入回收站并从回收站恢复。白板使用 `artifact_manage action: "trash"` 和 `"restore"`，携实际 `boardId`、`expectedEntryVersion` 与稳定 `commandId`。白板改名、固定、创建和复制也使用此工具，按列表或工具回执取得变更后的目录项资料。HTML 页面使用[独立页面的管理工具](html.md)。

只有用户明确授权的已回收白板才能永久删除。`purge` 可用单一 `boardId`，或使用 `artifactIds` 指定 1 至 100 个目标。批量提供 `expectedEntryVersions`。单件与批量都按 `deletedIds` 和 `failures` 逐项报告。`status:"purged"` 只表示请求已处理。清空时先在回收站取得完整且明确的删除范围。目录项在提交前被他人恢复时会拒绝永久删除。已获授权的清理范围是插件管理的数据，不延伸到用户自己的下载文件和来源文件。

遇到结果未知，用 `artifact_manage action: "receipt"` 和原 `commandId` 核对。归档导入回执加 `receiptKind: "archive"`。按实际回执决定是否继续，用原命令重试原输入。

## 批量与并发

直接写白板参见[工作区、原子提交与回执](collaboration.md#批量与并发)。失联用 `artifact_receipt` 原样核对本次 `artifact_apply` 请求。

## 元素的用途和保留字段

见[不同对象修改前后的检查项](whiteboard-format.md#元素的用途和保留字段)。

## 箭头的构成与路线

见[端口、转折与标签](whiteboard-format.md#箭头的构成与路线)。

## 媒体与绘图

- `artifact_assets({action:"import", boardId, commandId, assetPath})` 接收用户指定或本次任务生成的本机图片或视频，使用绝对路径，最大 20 MiB。保存 `asset.assetId` 和 `asset.src`。导入资源后仍需放置，独立图片或视频可从白板界面上传放置。文档图片块可复用 `asset.src`。
- `artifact_assets({action:"list", boardId})` 查资源目录，按 `nextCursor` 传 `assetCursor` 续页。单项原文用 `artifact_read` 的 `resource` 模式按 `assetId` [分段取回](agent-reading.md#版本权限和来源)。
- 用户要求删除指定资源时，用 `artifact_assets({action:"delete", boardId, assetId})`。当前内容、历史或备注仍引用时保留资源，说明阻碍。结果未知先回查列表。

## 独立文档

[按任务或选区读原文、核对跨作品依据与写回指定块](document.md)。

## 独立 HTML 页面

[评审选区、复现状态和保存源码](html.md)。

## 表格工作簿

[取值与单格修改](cells.md) · [批量更新与图表](batch.md) · [查找、工作表结构与导出](workbook.md)。

## 视图上下文与工作范围

按用户明确提供的白板或备注引用确定范围。手动附加的白板备注随用户发送的消息进入 Codex。已有打开视图的 `boardId` 和 `viewId` 时，可用 `artifact_read` 的 `context` 模式查询选择和视口。`artifact_context` 读取指定范围的保存态证据。滚动、光标、未保存编辑和现场截图由实际打开的视图确认。

## 评论、请求与会话

备注以稳定锚点定位点位、对象、文档块、待办或选择范围。正文、作者、回复和解决状态各自保留。创建时提供明确锚点与当前版本，冻结摘录可在定位、重排和对比时使用。附加到 Codex 对话需要用户或有权限的房主在支持能力的宿主中操作。网页上待附加的请求以实际状态展示。草稿附加成功后等待用户发送任务。

创建备注用 `artifact_feedback({action:"create", boardId, operationId, text, anchor})`。后续按[讨论线程](discussion.md)、[提交建议](propose.md)或[房主选择与撤回](ideas.md)处理。来宾的待附加请求由房主处理。

## 分享、历史与恢复

[角色、链接、历史预览与恢复](collaboration.md#分享历史与恢复)。

## 多 Agent 身份与活动

[登记范围、续租、跟随与交接](collaboration.md#多-agent-身份与活动)。

## 精确版本单元补读

[用保存版次核对历史差异](agent-reading.md#版本权限和来源)。

## 遗忘已移除成员

[区分遗忘与恢复访问](collaboration.md#遗忘已移除成员)。
