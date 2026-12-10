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
