# 读取或修改单元格

只取值用 `artifact_context({workbookId, sheetId, revision, address})`。附件有多个 `addresses` 时逐段读。按返回的实际范围核对，裁切时固定版次缩小范围。只知关键词或要找旧备注，见[工作簿](workbook.md)。

已知 `workbookId` 和 `sheetId` 时，读范围、写入、回读共三次调用。只在缺少工作表 ID 时用 `workbook_read({action:"info", workbookId})` 按名称从 `workbook.sheets[]` 取 `sheetId`。

1. `workbook_read({action:"range", workbookId, sheetId, address:"C7:E9"})` 读覆盖目标、相邻格和相关计算格的小范围。已指定版次就带上 `revision`。第 1 行是表头。`rows[].rowNumber` 对应行号，`values` 与返回的 `columns` 对齐，公式格另看 `formulas` 原文。
2. 用范围返回的 `revision` 作 `expectedRevision`。例如 `workbook_write({workbookId, sheetId, expectedRevision, commandId, address:"D8", values:[[2500]]})`。只传目标范围。若已定位离散格，用 `cells:[{rowId, columnId, value}]` 代替地址和二维值。数字直接传，文本用字符串，清空用 `null`，公式用 `{formula:"=SUM(B2:B8)"}`。传普通值会替换原公式。
3. 用回执的 **`revision`** 重读原范围，核对目标、邻格、公式和计算结果。`entryVersion` 只管目录项。
