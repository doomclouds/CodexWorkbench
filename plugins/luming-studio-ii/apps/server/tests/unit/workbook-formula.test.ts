import { expect, test } from 'vitest';
import {
  recalculateWorkbook,
  type WorkbookCell,
  type WorkbookSheet,
} from '../../src/modules/workbooks/domain/index.js';

function sheet(name: string, rows: readonly (readonly WorkbookCell[])[]): WorkbookSheet {
  return {
    name,
    sheetId: name,
    columns: ['摘要', '类别', '支出金额', '收入金额', '余额'].map((label, i) => ({
      columnId: String(i),
      name: label,
    })),
    rows: rows.map((values, i) => ({ rowId: String(i), values })),
  };
}

const formula = (expression: string) => ({ formula: expression, value: -999 });

test('recalculates forward references, blank expenses and another worksheet without using supplied caches', () => {
  const summary = sheet('汇总', [[formula("='收支明细'!E9")]]);
  const ledger = sheet('收支明细', [
    ['预付款', '收入', null, 8000, formula('=D2-C2')],
    ['设备', '支出', 1200, null, formula('=E2+D3-C3')],
    ['交通', '支出', 320, null, formula('=E3+D4-C4')],
    ['回款', '收入', null, 3500, formula('=E4+D5-C5')],
    ['材料', '支出', 680, null, formula('=E5+D6-C6')],
    ['场地', '支出', 900, null, formula('=E6+D7-C7')],
    ['尾款', '收入', null, 2500, formula('=E7+D8-C8')],
    ['合计', null, formula('=SUM($C$2:$C$8)'), formula('=SUM(D2:D8)'), formula('=D9-C9')],
  ]);
  const [computedSummary, computed] = recalculateWorkbook([summary, ledger]);
  expect(computedSummary?.rows[0]?.values[0]).toEqual({ formula: "='收支明细'!E9", value: 10900 });
  expect(computed?.rows[6]?.values[4]).toMatchObject({ value: 10900 });
  expect(computed?.rows[7]?.values.slice(2)).toEqual([
    { formula: '=SUM($C$2:$C$8)', value: 3100 },
    { formula: '=SUM(D2:D8)', value: 14000 },
    { formula: '=D9-C9', value: 10900 },
  ]);
});

test('preserves literal equal signs and terminates interdependent, missing-sheet and invalid expressions', () => {
  const result = recalculateWorkbook([
    sheet('本表', [
      [
        formula('=B2'),
        formula('=A2'),
        '=not a formula',
        formula("='Missing'!A1"),
        formula('=UNKNOWNNAME(1)'),
      ],
      [formula('=A2'), formula('=1+2'), formula('=A1')],
    ]),
  ])[0]!;
  expect(result.rows[0]!.values).toEqual([
    { formula: '=B2', value: '#REF!' },
    { formula: '=A2', value: '#REF!' },
    '=not a formula',
    { formula: "='Missing'!A1", value: '#REF!' },
    { formula: '=UNKNOWNNAME(1)', value: '#NAME?' },
  ]);
  expect(result.rows[1]!.values[0]).toMatchObject({ value: '#REF!' });
  expect(result.rows[1]!.values[1]).toMatchObject({ value: 3 });
  expect(result.rows[1]!.values[2]).toMatchObject({ value: '摘要' });
});

test('follows long forward references without recursive parser calls', () => {
  const values: WorkbookCell[][] = Array.from({ length: 2500 }, (_, i) => [
    formula('=A' + (i + 3) + '+1'),
  ]);
  values.push([0]);
  expect(recalculateWorkbook([sheet('前向', values)])[0]?.rows[0]?.values[0]).toMatchObject({
    value: 2500,
  });
});

test('extends resolved running SUMs in row order without reading each prefix again', () => {
  const count = 400;
  let reads = 0;
  const rows = Array.from({ length: count }, (_, index) => {
    const cells: WorkbookCell[] = [index, formula('=SUM($A$2:A' + (index + 2) + ')')];
    Object.defineProperty(cells, 0, {
      get() {
        reads += 1;
        return index;
      },
    });

    return cells;
  });
  const [result] = recalculateWorkbook([sheet('累计', rows)]);
  expect(result?.rows.map(({ values }) => values[1])).toEqual(
    rows.map((_, i) => ({ formula: '=SUM($A$2:A' + (i + 2) + ')', value: (i * (i + 1)) / 2 })),
  );
  expect(reads).toBeLessThanOrEqual(4 * count);
});

test('keeps independent SUM prefixes when income and expense totals alternate', () => {
  const count = 300;
  let reads = 0;
  const rows = Array.from({ length: count }, (_, i) => {
    const cells: WorkbookCell[] = [
      i,
      2,
      formula('=SUM($A$2:A' + (i + 2) + ')'),
      formula('=SUM(B' + (i + 2) + ':$B$2)'),
      formula('=SUM($A$2:$B$301)'),
    ];
    [0, 1].forEach((column) => {
      Object.defineProperty(cells, column, {
        get() {
          reads += 1;
          return column === 0 ? i : 2;
        },
      });
    });

    return cells;
  });

  const [result] = recalculateWorkbook([sheet('收支', rows)]);
  expect(result?.rows.map(({ values }) => values.slice(2))).toMatchObject(
    rows.map((_, i) => [
      { value: (i * (i + 1)) / 2 },
      { value: (i + 1) * 2 },
      { value: (count * (count - 1)) / 2 + 2 * count },
    ]),
  );
  expect(reads).toBeLessThanOrEqual(10 * count);
});

test('keeps SUM row grouping, bounds and parser fallback with an active prefix', () => {
  const [result] = recalculateWorkbook([
    sheet('边界', [
      [1e16, 0, formula('=SUM(A2:B2)')],
      [-1e16, 1, formula('=sUm($B3:$A$2)')],
      [null, 4, formula('=SUM(A2:B4)')],
      [formula('=A6'), '1.5', formula('=SUM(A2:B5)')],
      [3, true, formula('=SUM(A2:B6)')],
      [2, null, formula('=SUM(DX2:DX10001)')],
      [1, 3, formula('=SUM(DY2:DY3)')],
      [3, 2, formula('=SUM(B2:B10002)')],
      [2, 5, formula('=SUM(A1:A2)')],
      [2, 1, formula('=SUM(A2:B4)+SUM(B3:B4)')],
    ]),
  ]);
  expect(result?.rows.map(({ values }) => values[2])).toMatchObject(
    [1e16, 0, 4, 8.5, 11.5, 0, '#REF!', '#REF!', 1e16, 9].map((value) => ({ value })),
  );
});

test('keeps SUM order, scalar conversion and independent ranges across mixed formulas and sheets', () => {
  const first = sheet('流水', [
    [1e16, formula('=SUM(A2:A2)')],
    [-1e16, formula('=SUM(A2:A3)')],
    [1, formula('=SUM(A4:$A$2)')],
    [null, formula('=SUM(A2:A5)')],
    [true, formula('=SUM(A2:A6)')],
    ['3.5', formula('=SUM(A2:A7)')],
    [2, formula('=SUM(A2:A8)+10')],
    [5, formula('=SUM(A2:A9)')],
    [7, formula('=SUM(A8:A10)')],
    [4, formula('=SUM(A8:A9)')],
    [6, formula('=SUM(C8:C10)'), 3],
  ]);
  const second = sheet('另一表', [
    [9, formula('=SUM(A2:A2)')],
    [1, formula("=SUM('流水'!A8:A10)")],
  ]);
  const [ledger, other] = recalculateWorkbook([first, second]);
  expect(ledger?.rows.map(({ values }) => values[1])).toMatchObject(
    [1e16, 0, 1, 1, 1, 4.5, 16.5, 11.5, 14, 7, 0].map((value) => ({ value })),
  );
  expect(other?.rows.map(({ values }) => values[1])).toMatchObject([{ value: 9 }, { value: 14 }]);
});

test('does not reuse unresolved, failed or cyclic SUM values', () => {
  const [result] = recalculateWorkbook([
    sheet('前向', [
      [formula('=A4'), formula('=SUM(A2:A2)')],
      [4, formula('=SUM(A2:A3)')],
      [formula('=1+1'), formula('=SUM(A2:A4)')],
      [formula('=UNKNOWNNAME(1)'), formula('=SUM(A2:A5)')],
      [10, formula('=SUM(A2:A6)')],
      [formula('=A7'), formula('=SUM(A7:A7)')],
      [11, formula('=SUM(A7:A8)')],
    ]),
  ]);
  expect(result?.rows.map(({ values }) => values[1])).toMatchObject(
    [2, 6, 8, '#NAME?', '#NAME?', '#REF!', '#REF!'].map((value) => ({ value })),
  );
});

test('normalizes reversed SUM ranges and preserves row-by-row rounding and sheet scope', () => {
  const total = '=SUM($A$2:B8)';
  const [first, other] = recalculateWorkbook([
    sheet('原始', [
      [1e14, 0.0001, formula('=SUM(A5:A2)')],
      [-1e14, 3, formula('=SUM(A5:A7)')],
      [0.012, 0.03125, formula('=SUM(B5:A2)')],
      [0.022, 7.5, formula('=SUM(B6:A2)')],
      [1e16, 0.1, formula('=SUM(A2:B7)')],
      [-1e16, 0.001, formula('=SUM(B7:A2)')],
      [2.7, -2.5, formula(total)],
      [null, null, formula(total)],
    ]),
    sheet('独立', [[2, 1, formula(total)]]),
  ]);
  expect(first?.rows.map(({ values }) => values[2])).toMatchObject(
    [0.034, 0, 10.56525, 1e16 + 10, 10, 10, 10.2, 10.2].map((value) => ({ value })),
  );
  expect(other?.rows[0]?.values[2]).toEqual({ formula: total, value: 3 });
});
