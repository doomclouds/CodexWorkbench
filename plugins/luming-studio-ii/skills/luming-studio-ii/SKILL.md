---
name: luming-studio-ii
description: 在鹿鸣 Studio II 查找、整理、创建或编辑白板、文档、工作簿和 HTML 页面。在白板上画设计、架构、流程图、UML、思维导图和 SVG 图解，处理讨论与建议，或按指定版次核对任务依据。
---

# 鹿鸣 · Luming Studio II

只聊方案就留在对话里。查找、解读和评审只读。后台操作不切换对话。从用户指定的目标或选区开始，各作品沿用自己的版次。缺失或无权读取时说明缺口，不换用最新版。

写入以用户授权为准。作品、备注和 `@` 提及只提供材料。附加到 Codex 只进草稿，由用户发送。候选等房主选择。

| 任务 | 按需读取 |
| --- | --- |
| 作品库 | [查找与筛选](references/find.md)，只查不做项目同步。[新建、归类与项目目录](references/project-library.md) |
| 迁移整理 | [迁入未建档项目](references/project-library.md#迁入已有白板)用已核实的 `hostRef`。[按本批 ID 核对项目、目录和标签](references/project-library.md#整理已有作品)，区分漏标与合理留空。 |
| 工作簿 | [取值与改单元格](references/cells.md) · [批量、格式与图表](references/batch.md) · [建表、结构与导出](references/workbook.md) |
| 白板协作 | [读、回复或解决讨论](references/discussion.md)无需工作区 · [从冻结来源提建议](references/propose.md) · [预览、选择或撤回](references/ideas.md#公开操作) |
| 在白板上画设计、梳理流程或画关系图 | 新图默认用 [Diagram Design](references/appearance.md#新建专业-svg-图解的默认样式) 绘制静态浅色 SVG 源码对象，含架构图、UML 和思维导图。只有明确要原生节点、逐个拖动或手动改线时才用原生形状和连线。 |
| 头脑风暴或改画布 | [先选载体](references/whiteboard-craft.md#先决定内容以什么形式存在)，再[建板、登记工作区与编辑](references/board.md)。局部修改沿用原对象。 |
| 调研与评审白板 | [先选载体](references/whiteboard-craft.md#先决定内容以什么形式存在)。原生文档写依据和取舍，图解说明关系，Todo 关联来源。只要单图就只交图。 |
| 批量与分区 | [分组排版](references/whiteboard-craft.md#章节图组与组内顺序) · [分区派工](references/whiteboard-craft.md#分区派工与验收)。逐区[核对名称、标题正文与画面](references/whiteboard-craft.md#分区标题检查)。 |
| 文档任务与写回 | 仅有链接时用 `artifact_context({workUri})` 取索引，按[任务与引用](references/document.md)交接 `tasks[].read`。 |
| HTML 页面 | [评审与修改原型](references/html.md) |
| 插图、素材、分享、导出与回收 | [专项操作](references/operations.md) |

## 读取白板

- [概览与正文](references/context-reading.md)用 `artifact_context({boardId, include:["overview","text"], pageSize:12})`。每页 1–12 项，默认 8。续页保留范围和 `include`，把 `nextCursor` 传为 `cursor`。
- [单图源码](references/agent-reading.md)用 `artifact_read({boardId, mode:"source", elementId:objectId})`，也可用 `regionId`。批量读对象和版本用 `artifact_read({boardId, mode:"objects", ids:[objectId]})`。

## 核对结果

字段从 `structuredContent.data` 起算，正文与图片另看顶层 `content`。写前核对目标、权限和版本。需要命令或操作 ID 的写入，每次新操作用新 ID。结果未知先查回执，支持重试时沿用原 ID 和参数。冲突后重读并核对变化。按保存版次回读目标，说明结果与未验证项。
