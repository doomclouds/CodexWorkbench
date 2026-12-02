# 旧 HTML 图解与反馈

存量 HTML、图表和图解在白板中采用静态呈现。读取按实际对象、保存版次或备注冻结来源，沿用现有对象 ID 与源码引用。

## 定位和阅读源码

1. 用 `artifact_context` 定位对象或冻结备注，读概要、文字和结构。反馈里保留的 `data-studio-id`、标题、原文摘录及位置可帮助确认目标。
2. 用 `artifact_read mode: "source"` 传板 ID、对象 ID，需要时传 `feedbackId` 或 `sourceRevision`，按返回的 `nextCursor` 拼接同版正文。
3. 已原位转换为 SVG 时，房主可用 `artifact_read mode: "converted-source"` 传原对象 ID。省略 `conversionRevision` 读取最近一次留存的 HTML，继续分页时保留转换版次和对象范围。
4. 处理旧节点备注时保留冻结摘录和历史身份。节点缺失或歧义时按实际情况说明。

## 受控迁移

需要静态图解时，确认原图和候选 SVG 布局后，使用 `artifact_apply` 的 `content.convertEmbedToSvg`，携实际正文、几何及旧源码版本。房主转换后可继续使用同一画布对象。通过[白板对象格式](whiteboard-format.md#svg-源码图解)查看当前 SVG 契约。

需要保留交互时，使用界面的「另存为 HTML 页面」，或读取授权的旧源码再用 `html_page_manage action: "create"` 创建独立页面。独立作品按照自己的 ID 和正文修订运行，详见[作品操作](operations.md#独立-html-页面)。

## HTML 资源检查

核对旧源码依赖的资源与实际授权范围。新 SVG 源码采用局部引用和系统字体，静态图解遵循 [Diagram Design 的图种及默认主题](appearance.md#新建专业-svg-图解的默认样式)。含 Web 脚本及页面媒体的互动作品使用独立页面沙箱。
