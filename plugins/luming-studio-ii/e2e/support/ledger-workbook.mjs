export function ledgerSheet(name, columnNames, rows) {
  return { name, columnNames, rows: rows.map((values) => ({ values })) };
}

function formula(expression) {
  return { formula: expression };
}

export function ledgerSheets() {
  return [
    ledgerSheet(
      "收支明细",
      ["摘要", "类别", "支出金额", "收入金额", "余额"],
      [
        ["项目预付款", "收入", null, 8000, formula("=D2-C2")],
        ["设备租赁", "支出", 1200, null, formula("=E2+D3-C3")],
        ["现场交通", "支出", 320, null, formula("=E3+D4-C4")],
        ["阶段回款", "收入", null, 3500, formula("=E4+D5-C5")],
        ["联调材料", "支出", 680, null, formula("=E5+D6-C6")],
        ["场地费用", "支出", 900, null, formula("=E6+D7-C7")],
        ["验收尾款", "收入", null, 2000, formula("=E7+D8-C8")],
        ["合计", null, formula("=SUM(C2:C8)"), formula("=SUM(D2:D8)"), formula("=D9-C9")],
      ],
    ),
    ledgerSheet(
      "月度汇总",
      ["期间", "支出总额", "收入总额", "净余额"],
      [["本期", formula("='收支明细'!C9"), formula("='收支明细'!D9"), formula("='收支明细'!E9")]],
    ),
  ];
}

function ledgerPresentation(lastRow, lastColumn, firstAmountColumn) {
  const celldata = Array.from({ length: lastRow + 1 }, (_, r) =>
    Array.from({ length: lastColumn + 1 }, (_, c) => {
      const v = { ff: 1, fs: 11, vt: 0 };
      if (r === 0) {
        return { r, c, v: { ...v, bl: 1, bg: "#2b5352", fc: "#ffffff", ht: 0 } };
      }

      if (r === lastRow) {
        Object.assign(v, { bl: 1, bg: "#efede7" });
      }
      if (c >= firstAmountColumn) {
        Object.assign(v, { ct: { fa: "¥#,##0.00", t: "n" }, ht: 2 });
      }
      return { r, c, v };
    }),
  ).flat();

  return {
    celldata,
    config: { columnlen: { 0: 235, 1: 125, 2: 160, 3: 160, 4: 160 } },
    frozen: { type: "row" },
  };
}

export function ledgerSheetPresentation() {
  const detail = ledgerPresentation(8, 4, 2);
  const dataVerification = Object.fromEntries(
    Array.from({ length: 7 }, (_, index) => [
      index + 1 + "_1",
      { type: "dropdown", type2: false, value1: "收入,支出", prohibitInput: true },
    ]),
  );

  return [{ ...detail, dataVerification }, ledgerPresentation(1, 3, 1)];
}
