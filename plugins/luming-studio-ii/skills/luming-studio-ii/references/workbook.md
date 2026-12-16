# 工作簿查找、建表和导出

## 查找内容

只知道工作簿时，用 `artifact_context({workbookId})` 看各表大小与 CSV 样本。已有地址见[取值或修改单元格](cells.md)。旧附件用 `workbook_read({action:"note", workbookId, noteId})` 找回选区和版次。

只知道关键词时，可以用 `workbook_read({action: "find", workbookId, sheetId, address: "A2:A9", query: "尾款"})`。省略工作表即可查整本，传 A1 地址时须指定工作表。默认查原始值，可以用 `matchIn: "formula"` 查公式原文，或用 `"both"` 同时查找。按 `nextCursor` 续页时沿用原条件与保存版本。

命中会给出工作表、地址、行列序号和稳定的行列 ID。表头在第 1 行，只有列 ID；改表头可用地址批量写入或按列 ID 改名。命中长值或长公式会标记截取，需要原文时再按同一版本读取该格。比如从「验收尾款」取 `rowId`，接着用「收入金额」列的 `columnId` 修改这一行的收入。写入须提供查找回执的 `revision`，版本冲突时先重查。

矩形更新时，`workbook_write` 的 `address` 可写左上角或与 `values` 尺寸一致的地址范围。回执的 `address` 是实际覆盖范围。表头须用文本。

大范围按 A1 地址读时沿用 `revision` 和 `nextAddress`，也可传 `rowOffset, rowLimit, columnOffset, columnLimit` 代替地址。偏移从 0 开始，按 `nextRowOffset` 续页时保留原列范围和版次。

## 建表与结构操作

用 `workbook_manage({action: "create", commandId, title, projectId, folderId, sheets})` 新建。每张表提供 `name`、`columnNames` 和可选的 `rows: [{values}]`，行值按列顺序填写。协议编号 `0012` 和十六进制码用字符串，真正参与数值处理的数据用数字。公式用对象 `{formula: "=SUM(D2:D8)"}` 表达。字符串 `"=SUM(D2:D8)"` 会按原文保存。从 `workbook.workbookId`、`workbook.sheets[]` 和 `workbook.revision` 取回实际 ID 与版次。

`workbook_manage` 还可用 `add_sheet`、`append_rows`、`append_columns`、`rename_column` 或 `rename_sheet`。按 `workbook_read` 的 `info` 取得当前工作簿版本和目标 ID，写时传 `workbookId`、`expectedRevision`、`commandId`，按回执的 `workbook.revision` 复查结构。数据、格式和图表要一起保存时用[批量操作](batch.md)。

需要下拉时可在批次中加入 `{kind:"set_validation", sheetId, address:"B2:B8", values:["收入","支出"], rejectInvalid:true}`。格式只改传入的属性。

## 导出

需要交付文件时，用 `workbook_export({workbookId, revision})` 导出已核对的 Excel 工作簿。读者需要用浏览器离线切换工作表时，传 `format: "html"`。回执给出文件名、大小、格式和本机下载路径。检查实际文件、工作表与所选版次。也可在「分享」中选择「导出」。
