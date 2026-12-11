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

## 文献插件运行依赖

`agentero-library` 的预构建运行文件包含 MCP SDK、React、PDF.js 等第三方组件。对应版本、来源及许可原文保存在插件的 [第三方许可证](plugins/agentero-library/assets/licenses/THIRD_PARTY_LICENSES.txt) 与 [索引](plugins/agentero-library/assets/licenses/manifest.json) 中；插件缓存可独立取得这些许可。Agentero CLI 由用户自行安装，不随本仓库分发其可执行文件或原生 PDFium。

## 文献插件翻译排版核心

`plugins/agentero-library/src/app/pdf/translation/` 中注明来源的类型、阅读顺序、覆盖检查与排版代码，移植或适配自 poco-ai 的 motif MIT 核心，经由 [agentero-dsh-plugin 固定提交](https://github.com/poco-ai/agentero-dsh-plugin/tree/2c0a7f85e0e3a1b78673f95abc187e04852a7f4f/packages/pdf/src/client/translation) 获取。版权为 `Copyright (c) 2026 poco-ai`，许可原文保留于源码的 `MOTIF-LICENSE.txt`，并随运行包归档到 [sources/motif-translation/MOTIF-LICENSE.txt](plugins/agentero-library/assets/licenses/sources/motif-translation/MOTIF-LICENSE.txt)。这份许可仅适用于有明确声明的翻译核心，不扩展到未确认许可的 DSH 宿主集成或界面代码。

## Studio II 的 CSS 资源校验

Studio II 使用 `@csstools/css-tokenizer@4.0.2` 解析 HTML 内的 CSS 资源引用。MIT 许可随插件分发。[许可原文](plugins/luming-studio-ii/assets/licenses/css-tokenizer.txt)

## Studio II 的工作簿导出

Studio II 使用 `write-excel-file@4.1.8` 生成 XLSX，以及 `fflate@0.8.3` 写入压缩部件。两项 MIT 许可随插件分发。写入 Excel 字符串时，Studio II 复用上游 v4.1.10 的转义方式，保留类似 `_x0041_` 的字面文本。[write-excel-file 许可](plugins/luming-studio-ii/assets/licenses/write-excel-file.txt) · [fflate 许可](plugins/luming-studio-ii/assets/licenses/fflate.txt) · [上游修复](https://github.com/catamphetamine/write-excel-file/pull/26)

## Studio II 的工作簿编辑器

工作簿使用 FortuneSheet React/Core 1.0.4 和 Formula Parser 0.2.13（MIT），图表使用 Apache ECharts 6.1.0（Apache 2.0）。本仓库补丁让 FortuneSheet 在禁止动态代码生成的宿主内插入行，保留单元格文本并解析剪贴板表格，让公式中的空白引用参与数值运算。固定版本及传递依赖的许可和公告随插件分发。[第三方许可证](plugins/luming-studio-ii/assets/licenses/workbook-editor/README.md)

## Studio II 的文档导出

Studio II 使用 docx 9.16.2 生成 Word 文件，使用 Marked 15.0.12 解析文档中的 Markdown。docx 使用 nanoid 6.0.2。这些组件的版权和许可随插件分发。[文档导出组件许可](plugins/luming-studio-ii/assets/document-export-notices.txt)
