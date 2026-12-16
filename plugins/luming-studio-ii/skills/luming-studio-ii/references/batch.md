# 一次保存数据、格式和图表

已知工作表 ID 时直接读范围，整批修改只需读、写、回读三次。缺少工作表 ID 才用 `workbook_read({action:"info", workbookId})` 从 `workbook.sheets[]` 取 `sheetId`。用 `workbook_read({action:"range", workbookId, sheetId, address:"A1:B3", includePresentation:true})` 读目标和相关计算格，检查 `presentation` 中已有的格式、验证和图表。跨表读取固定同一 `revision`。

用范围返回的 `revision` 作 `expectedRevision`，只提交一次 `workbook_batch({workbookId, expectedRevision, commandId, edits})`。按实际任务替换以下 `edits` 示例中的地址、值和标识。

```js
[
  {kind:"write_range", sheetId, address:"B2", rows:[{values:[30]}]},
  {kind:"format_range", sheetId, address:"B2:B3", style:{numberFormat:{kind:"currency", currencySymbol:"¥", decimalPlaces:2}}},
  {kind:"create_chart", sheetId, chartId:"cost", type:"line", title:"材料费", source:"A1:B3", position:"D2"}
]
```

公式写成 `{formula:"=SUM(B2:B3)"}`，等号开头的字符串仍是文本。只改已有图表时沿用其 ID，例如 `{kind:"update_chart", sheetId, chartId, position:"H5"}`。整批按顺序原子提交，失败后核对是否仍为原版，别拆单补写。

用回执的 **`revision`** 作 `revision` 重读相同范围，核对 `rows[].values`、`formulas`、邻格，以及 `presentation.styles`、`validations` 和 `charts` 中的改动。
