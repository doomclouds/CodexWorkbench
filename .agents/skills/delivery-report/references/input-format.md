# 报告输入

命令：`node scripts/render-report.mjs <input.json> <output.html>`。也可用脚本绝对路径。输出放项目 artifacts 下。

结构如下，替换为本次真实内容；图片相对 JSON 位置，支持 PNG、JPEG、WebP，保持原图字节。

```json
{
  "project": "项目名称",
  "version": "本次版本",
  "title": "修复报告",
  "summary": "一项修复完成，一项原因待确认。",
  "delivery": "本次核实的提交、合并、安装或 issue 处理状态。",
  "links": [{ "label": "本次 PR", "url": "https://github.com/owner/repository/pull/1" }],
  "sections": [
    {
      "title": "备注请求能发现",
      "navTitle": "备注提醒",
      "status": "done",
      "statusText": "已验证",
      "summary": "简短说明问题、原因与改动。",
      "comparisons": [{
        "explanation": "需要时，在这一组前后图前补一句结果。",
        "before": { "path": "before.png", "label": "修复前", "caption": "实际问题表现。" },
        "after": { "path": "after.png", "label": "修复后", "caption": "实际观察到的变化。" }
      }],
      "details": {
        "summary": "查看失败重试与窄屏",
        "paragraphs": ["必要补充说明。"],
        "images": [{ "path": "narrow.png", "label": "窄工作区", "caption": "本次验证尺寸与结果。" }]
      },
      "note": "必要的证据范围或限制。"
    },
    {
      "title": "发送按钮偶尔置灰",
      "status": "pending",
      "statusText": "原因待确认",
      "summary": "本次查到什么，不能确认什么；尚未修复。",
      "images": [{ "path": "reported.png", "label": "现场截图", "caption": "用户原图。" }],
      "links": [{ "label": "原始来源", "url": "https://example.com/source" }]
    }
  ],
  "verification": {
    "summary": "本次实际验证与数据范围。",
    "rows": [{ "label": "检查", "value": "实际检查结果。" }, { "label": "未验证", "value": "未验的平台或场景。" }]
  },
  "date": "本次报告日期"
}
```

- 顶层必填 `project`、`summary`、非空 `sections`；`title` 默认“修复报告”，其余顶层字段可省。
- 每项必填 `title`、`status`、`summary`。`status` 为 `done`／`partial`／`pending`，控制色彩与默认标签；`statusText` 可填写真实状态，例如“#23 已修复”。`summary` 可为字符串或字符串数组，按段落显示。
- `comparisons` 可有多组，每组必须有 `before`、`after`。无可比画面时省略，改用 `images` 或文字说明。
- 图片必填 `path`、`label`，`caption` 可省。单张 `images` 较宽，前后图并排，窄屏堆叠；折叠详情中的图按网格显示。
- `details` 可含 `summary`、`paragraphs`、`images`；没有补充就省略。验证 `rows` 自动放折叠区。
- 链接只支持 HTTP(S)，文字按纯文本转义，不接受原始 HTML。输入不应包含凭据或私有邀请链接。
- `date` 由调用方按当前用户时区填写。PR／issue、平台、测试数及校验码显式填入；生成器不默认“已合并”或“已通过”。
