# 第三方素材声明

## OpenAI MCP Extensions

- 来源：[openai/mcp-extensions](https://github.com/openai/mcp-extensions)，参考提交 `39f91ad0bdf1435aadb879172ab2467d0e97cead`。
- 许可：Apache License 2.0，原文保留在 [UPSTREAM-LICENSE.txt](docs/references/codex-plugin-ui/UPSTREAM-LICENSE.txt)。
- 原样保留的文件：
  - `docs/references/codex-plugin-ui/official-thread-panel.png`，来自上游 `docs/resources/02-thread-tray.png`。
  - `docs/references/codex-plugin-ui/official-plugin-settings.png`，来自上游 `docs/resources/07-settings-entrypoint.png`。

图片用于识别 Codex 官方扩展容器与配置入口，未作图像修改。项目 MIT 许可证不替代上述上游许可。用户提供的平台对照图与生成的原型不列为该上游仓库的原始文件。

## Luming Skills 技能译作与改编

`luming-skills` 收录来自 pstack 和 multica-ai 的技能译作与改编。固定来源、上游归属与随包保留的许可见 [Luming Skills 说明](plugins/luming-skills/README.md#上游许可)。

## Studio II 的工作簿导出

Studio II 使用 `write-excel-file@4.1.8` 生成 XLSX，以及 `fflate@0.8.3` 写入压缩部件。写入 Excel 字符串时，Studio II 复用上游 v4.1.10 的转义方式，保留类似 `_x0041_` 的字面文本。[上游修复](https://github.com/catamphetamine/write-excel-file/pull/26)

## Studio II 的工作簿编辑器

工作簿使用 FortuneSheet React/Core 1.0.4 和 Formula Parser 0.2.13（MIT），图表使用 Apache ECharts 6.1.0（Apache 2.0）。本仓库补丁让 FortuneSheet 在禁止动态代码生成的宿主内插入行，保留单元格文本并解析剪贴板表格，让公式中的空白引用参与数值运算。

[FortuneSheet React 补丁](patches/@fortune-sheet__react@1.0.4.patch)还会在关闭工作簿时取消尚未触发的链接提示，避免延迟回调继续持有工作表。

## Studio II 的文档编辑器

富文本编辑器使用 [prosemirror-history 1.5.1](plugins/luming-studio-ii/assets/prosemirror-history-license.txt)（MIT）管理撤销和重做。[本仓库补丁](patches/prosemirror-history@1.5.1.patch)改用弱键缓存记录各组插件的历史选项，让关闭后的编辑视图可以释放。

## Studio II 的文档导出

Studio II 使用 docx 9.16.2 生成 Word 文件，使用 Marked 15.0.12 解析文档中的 Markdown。docx 使用 nanoid 6.0.2。这些组件的版权和许可随插件分发。[文档导出组件许可](plugins/luming-studio-ii/assets/document-export-notices.txt)
