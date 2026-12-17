# 白板对象格式

先按[白板表达与布局](whiteboard-craft.md#先决定内容以什么形式存在)选载体，再查对象字段。新图解用 [SVG 源码对象](#svg-源码图解)，保留对象及内部节点的稳定身份。

## 读取和提交

用 `artifact_read mode: "objects", ids` 取得保存态 `items[].object` 和 `items[].payload`。概要用于找 ID 和坐标，`source` 可分段取得较大的 SVG 或 JSON 原文。读取范围、版本和游标见[有界读取](agent-reading.md#先定位再读取)。

实际写入前通过 `artifact_activity` 声明目标工作区。`artifact_apply` 使用 `boardId`、稳定 `taskId`、当前 `generation`、稳定 `commandId` 与有序 `operations`。每项是 II 的 Protobuf JSON，只有 `geometry` 或 `content` 一个分支。外层已给白板和命令 ID，内层沿用该请求上下文。读出的 `geometryVersion` 作为 `expectedGeometryVersion`，读出的 `payloadVersion` 作为 `expectedPayloadVersion`。`uint64` 以十进制字符串传入。收到拒绝或冲突先核对原回执与目标现状。

| 目标 | 当前操作 |
| --- | --- |
| 创建原生对象 | `geometry.create.object` 填对象元数据，`initialPayload` 按需填对应正文。给独立且不冲突的 `objectId`，服务产生版本 |
| 拉伸、旋转、调整连线 | `geometry.transform.kind` 采用 `BOARD_TRANSFORM_KIND_RESIZE`、`BOARD_TRANSFORM_KIND_ROTATE` 或 `BOARD_TRANSFORM_KIND_CONNECT`，`objects[]` 含目标版本和新几何或连线数据 |
| 锁定、删除、复制、分组 | `geometry.changeLock`、`delete`、`duplicate`、`group`、`ungroup`。复制使用新 ID，框内对象和相关端点按实际变更核对范围 |
| 创建分区、排布 | `geometry.createSection` 给所含对象、`sectionId` 和标题。`geometry.arrange` 给 `targets` 及 `BOARD_ARRANGE_PRESET_TIDY` 或对应的六方向对齐枚举 |
| 层级 | `geometry.reorder` 带目标、`direction` 和当前 `expectedBoardRevision`。方向使用 `BOARD_LAYER_DIRECTION_FORWARD`、`BACKWARD`、`FRONT` 或 `BACK` 的完整枚举值 |
| 样式与名称 | `geometry.style.targets[]` 中嵌套目标及适用的 `expectedPayloadVersion`，`patch` 仅填实际变化的样式和 `label` |
| 正文 | `content` 带对象 ID 和正文版本，依类型使用 `text`、`document`、`todo`、`table`、`svgSource`、`sticker`、`crop` 或 `link` |

锁定保护位置、尺寸、旋转、连接和相关结构。解锁须有明确授权，按实际服务支持的操作核对。源文件、状态、视觉填充和正文各自提交。Agent 写入有真实范围校验，跨板粘贴和全局调色板交由白板界面处理。恢复旧版和撤销通过[历史和恢复](collaboration.md#分享历史与恢复)入口。

用户明确要逐个拖动节点或手动改线时，可按下例创建两个原生节点和一根关联线。先在包含它们的空白区域申请 `scope.bounds`，如 `x: 40, y: 120, width: 640, height: 200`。替换为实际白板 ID 和 `begin` 返回的 `generation`。对象 ID 与命令 ID 供演示，本次运行需按方案查重并替换。

```json
{
  "boardId": "launch-board",
  "taskId": "draw-approval-flow",
  "generation": "actual-generation",
  "commandId": "draw-approval-flow-1",
  "operations": [
    {
      "geometry": {
        "create": {
          "object": {
            "objectId": "request-in", "kind": "shape", "label": "提交申请",
            "geometry": { "x": 80, "y": 160, "width": 220, "height": 100 },
            "shape": { "outline": "rounded" },
            "appearance": { "fill": "#E6EEFF", "stroke": "#345E96" }
          },
          "initialPayload": { "text": { "text": "提交申请" } }
        }
      }
    },
    {
      "geometry": {
        "create": {
          "object": {
            "objectId": "approval", "kind": "shape", "label": "核对审批",
            "geometry": { "x": 400, "y": 160, "width": 220, "height": 100 },
            "shape": { "outline": "rounded" },
            "appearance": { "fill": "#D5EBE4", "stroke": "#256049" }
          },
          "initialPayload": { "text": { "text": "核对审批" } }
        }
      }
    },
    {
      "geometry": {
        "create": {
          "object": {
            "objectId": "approval-flow", "kind": "connector", "label": "送审",
            "geometry": { "x": 300, "y": 210, "width": 100, "height": 1 },
            "connector": {
              "start": { "point": { "x": 300, "y": 210 }, "attachment": { "objectId": "request-in", "port": "CONNECTOR_PORT_RIGHT" } },
              "end": { "point": { "x": 400, "y": 210 }, "attachment": { "objectId": "approval", "port": "CONNECTOR_PORT_LEFT" } },
              "startHead": "CONNECTOR_HEAD_NONE", "endHead": "CONNECTOR_HEAD_ARROW"
            }
          },
          "initialPayload": { "text": { "text": "送审" } }
        }
      }
    }
  ]
}
```

## 通用字段

对象元数据使用 `objectId`、`kind`、`label` 和 `geometry: {x, y, width, height, rotation}`。坐标采用白板世界单位。`parentId` 是包含关系，`groupId` 是共同分组。移动、复制或删除分区及组时，核对相关对象、包含关系和绑定箭头的实际变更。固定方向的分区、文档、待办、表格和嵌入区域保留其支持的朝向。

`appearance` 用于形状填充和边框，字段含 `fill`、`stroke`、`strokeWidth`、`dashed` 和 `hollow`。颜色用实现支持的十六进制值或 `transparent`，省略时沿用对象主题默认。普通文字在 `payload.text` 中使用 `text`、`color`、`fontFamily`、`fontSize`、`bold`、`italic` 和 `align`。对齐使用 `TEXT_ALIGNMENT_LEFT`、`CENTER` 或 `RIGHT` 的完整枚举。正文中可用原生富文本标记，例如粗体、斜体、链接与列表。需要页面布局时使用嵌入区域。链接使用有效 HTTP(S)。详见[配色与可读性](appearance.md)。

## 名称与标题

整板标题由 `artifact_manage` 的 `title` 管理。SVG 图解、文档和分区的外层名称写入对象 `label`，文档正文使用 `document.title`。正文标题应服从内容的层次，外层名称用于定位对象。采用用户给的名称或有实际含义的简短主题，如「录制入口与路径设置」「验收记录 · 导出与恢复」。

对象已有可辨识标题时可省略重复的独立文字。多个对象公用的章节标题、导语或独立说明按实际换行高度安排。占用范围包含框外标题、分区名和留白。读回 `object.label` 与实际正文标题并检查画面。仅改源码或某段正文时保留原名称。

创建分区时，向 `geometry.create.object.label` 或 `geometry.createSection.title` 提交去除首尾空白后仍有内容的名称。更名可用 `geometry.style.patch.label` 或 `content.text`，并带上目标的当前版本。白板会一并保存分区名称与画布标题正文。提交后按[分区标题检查](whiteboard-craft.md#分区标题检查)核对 `object.label`、`payload.text.text` 及同版画布。

## 各类对象

### 文字、便签和分区

`text` 为无框文字，`note` 为便签，`section` 为分区。创建分区用 `section: {transparent: true}` 或实际需要的外观。原生标签保留文本宽高、对齐和字号。改变边界前辨识分区内部成员，删除分区时按授权处理其内容与连线。

### 形状

`kind: "shape"` 使用 `shape.outline`。支持 `rect`、`rounded`、`ellipse`、`diamond`、`pill`、`hexagon`、`parallelogram`、`database`、`queue`、`document`、`cloud` 和 `person`。使用等宽高椭圆表达圆形。边框、文字和半透明外观通过各自的字段维护，保证标签留白和视觉对比。

### 笔迹

`kind: "ink"` 的 `ink.width` 是实际笔宽，`initialPayload.ink.points` 是 `{x, y}` 数组，每个坐标归一化到对象框内的 0 到 1。保存原始点和线宽。颜色及虚线由 `appearance.stroke` 和 `appearance.dashed` 表达。保持笔迹与可绑定节点的语义区别。

### 箭头

`kind: "connector"` 的 `connector.start`、`end` 都保留世界坐标 `point`，连接对象时另有 `attachment: {objectId, port}`。侧边用 `CONNECTOR_PORT_TOP`、`BOTTOM`、`LEFT`、`RIGHT` 的完整枚举。`startHead` 和 `endHead` 分别用 `CONNECTOR_HEAD_NONE`、`ARROW` 或 `CIRCLE` 的完整枚举。

优先用清晰的直线或正交折线。`bends` 为实际世界坐标点，`relativeBends` 通过 `firstAxis: "BEND_AXIS_HORIZONTAL"` 或 `"BEND_AXIS_VERTICAL"` 与 `offsets` 表达相对偏移。沿用当前对象所读的路由表示，每条线用同一种。反转关系时一起核对端点、侧边、路由和头部。`labelOffset` 用于留出标签空间。绕开遮挡以实际画面核实。

### 图片和视频

图片保存 `payload.image.src`、`href`、`naturalSize` 与裁剪参数。`crop` 用 `{zoom, x, y}`，x/y 为 0 到 1，`zoom` 至少 1。裁剪保留原资源，提交 `content.crop` 使用实际正文版本和原图尺寸。视频用 `payload.video.src` 和 `poster`。已存在的无封面视频可由支持的导出路径读取实际首帧。独立媒体通过白板「图片」「视频」入口放置。

专业图表和图解使用[原生 SVG 源码](#svg-源码图解)。需要脚本交互时创建[独立 HTML 页面](operations.md#独立-html-页面)。

### 表格、链接和贴纸

表格 `payload.table.grid` 包含 `rows[].cells`、`rowIds`、`columnIds`、`columnWidths` 和可选 `head`。单元格选择 `text`、`number`、`boolValue` 或 `nullValue`。只改单元格时保留原行列身份，增删行列时同步更新对应 ID 和列宽。`content.table.table` 载入完整表格负载。

链接对象的 `payload.link.href` 指向真实地址，`content.link` 提交标题和地址。贴纸使用已存在的 `stickerId`，如 `heart`，可保留已有字符 `fallback`。贴纸与附着对象的关系由几何元数据管理。统计反馈时保留真实作者、身份和意见，普通表情只按其实际用途计算。

### 任务清单

`todo` 正文含 `title` 和 `items[]`。任务字段是 `itemId`、`text`、`checked` 和可选 `sourceRef`。来源指向真实 `objectId`，可附 `boardId`、`blockId`、`itemId` 或 `version`。用 `artifact_read mode: "tasks", elementId` 读取，可按 `itemIds` 和 `checked` 筛选。

先创建空清单。读回正文版本后，用 `content.todo.edits` 的 `insert` 添加带来源的任务行。后续也可用 `rename`、`update`、`deleteItemId`、`move`。插入和移动的 `placement` 用 `first: true`、`append: true` 或 `afterItemId`。勾选一行用 `{"update":{"itemId":"verify-approval","checked":true}}`。保留清单和行 ID，写入附带当前清单的 `expectedPayloadVersion`。

### SVG 源码图解

使用 `kind: "svg"`，填写对象 ID、外层 `label`、真实几何和分区。初始正文是 `geometry.create.initialPayload.svg: {source}`，传入带命名空间和 `viewBox` 的完整 SVG。读取使用 `artifact_read mode: "source"`。改源提交 `content.svgSource: {source}` 和实际 `expectedPayloadVersion`。

按[图解样式与验收](appearance.md#新建专业-svg-图解的默认样式)确定主题和布局。用 `<title>` 和 `<desc>` 说明图意，保留图内唯一且稳定的 `data-studio-id`。使用系统字体和局部引用，如 `url(#arrow)`。提交前排除脚本、活动文档、事件属性、外部地址和 `data:` 资源。

创建或调整图解时，按实际正文区域核对图面边界与画布验收。[SVG 图解的统一画幅](whiteboard-craft.md#svg-图解的统一画幅)

### 文档区域

创建 `kind: "document"` 时省略 `geometry.create.initialPayload`，传空对象 `{}` 会被拒绝。读回正文版本后用 `content.document: {title, schemaVersion: 1, blocks}` 写入段落。块 JSON 是正文的权威数据，局部修改及导出见[文档区域与段落修改](document-regions.md)。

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

新建带文字的原生连线时，`label` 和 `initialPayload.text.text` 用同一条简短说明，避免画布和导出显示不同内容。检查转折和箭头附近有没有被标签底色遮住，空标签也要看。必要时按实际留白调整 `connector.labelOffset` 的 `x`、`y`。验证拖动和改接时用副本，检查两端的绑定和箭头落点。

直线与正交折线优先。已有 `bends` 或 `relativeBends` 时沿用它的表示方式。复杂的绕障以实际画面为依据。图解内部节点用于图面关系，只有实际存在的原生目标才能获得对象绑定。字段见[箭头对象格式](#箭头)。

## 资源和备份

本地媒体通过 `artifact_assets({action:"import", boardId, commandId, assetPath})` 和用户授权的绝对 `assetPath` 导入，用返回的 `asset.src`。文档图片和保存态媒体沿用该资源引用。普通资源路径、局部读取和移除流程见[媒体与绘图](operations.md#媒体与绘图)。

完整 `.studio.zip` 为 `luming-studio-archive` v4，保存作品历史、备注、素材等完整备份。当前整板可由界面或 `artifact_export({boardId, format:"zip"})` 导出。按授权用 `artifact_manage({action:"import", archivePath, commandId})` 传绝对路径导入为新白板，结果以返回的新 ID 和当前格式核对。局部和历史版本文件通过相应导出选项处理。
