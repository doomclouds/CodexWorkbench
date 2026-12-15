import {
  calcSelectionInfo,
  defaultContext,
  execFunctionGroup,
  groupValuesRefresh,
  isAllowEdit,
  type CellMatrix,
} from '@fortune-sheet/core';
import { expect, test, vi } from 'vitest';
import { readNativeCellValue } from '../../src/data/workbooks/editor.js';

function workbook(data: CellMatrix) {
  const ctx = defaultContext({
    globalCache: { undoList: [], redoList: [] },
    cellInput: { current: null },
    fxInput: { current: null },
    canvas: { current: null },
    cellArea: { current: null },
    workbookContainer: { current: null },
  });
  const id = 'revenue';
  const calcChain = data.flatMap((row, r) =>
    row.flatMap((cell, c) => (cell?.f ? [{ r, c, id }] : [])),
  );
  ctx.currentSheetId = id;
  ctx.hooks.readSelectionInput = readNativeCellValue;
  ctx.luckysheetfile = [{ id, name: '收入', data, calcChain }];
  return {
    cache: ctx.formulaCache,
    ctx,
    update(amount: number) {
      execFunctionGroup(ctx, 1, 0, amount, id);
      groupValuesRefresh(ctx);
    },
  };
}

test('resolves the active sheet once per edit check and honors all levels of locking', () => {
  const { ctx } = workbook([
    [{ v: 1 }, null],
    [{ v: 2 }, { v: 3 }],
  ]);
  const sheet = ctx.luckysheetfile[0]!;
  let lookups = 0;
  ctx.luckysheetfile = [
    { id: 'other', name: 'Other', data: [[{ lo: 1 }]] },
    {
      ...sheet,
      get id() {
        lookups++;

        return sheet.id;
      },
    },
  ];
  const all = [{ row: [0, 1], column: [0, 1] }];
  const first = [{ row: [0, 0], column: [0, 0] }];
  const current = ctx.luckysheetfile[1]!;
  expect(isAllowEdit(ctx, all)).toBe(true);
  expect(lookups).toBe(1);
  current.data![1]![1]!.lo = 1;
  expect(isAllowEdit(ctx, all)).toBe(false);
  expect(isAllowEdit(ctx, first)).toBe(true);
  current.config = { authority: { sheet: 1 } };
  expect(isAllowEdit(ctx, first)).toBe(false);
  current.data![0]![0]!.lo = 0;
  expect(isAllowEdit(ctx, first)).toBe(true);
  expect(isAllowEdit(ctx, [{ row: [0, 0], column: [0, 1] }])).toBe(false);
  ctx.config = { rowReadOnly: { 0: 1 } };
  expect(isAllowEdit(ctx, first)).toBe(false);
  ctx.config = { colReadOnly: { 0: 1 } };
  expect(isAllowEdit(ctx, first)).toBe(false);
  ctx.config = {};
  ctx.allowEdit = false;
  expect(isAllowEdit(ctx, first)).toBe(false);
});

test('summarizes raw visible values without treating formatted labels or numeric text as numbers', () => {
  const { ctx } = workbook([
    [
      { v: 1200, m: '¥1,200.00', ct: { t: 'n' } },
      { v: 0.25, m: '25%', ct: { t: 'n' } },
      { v: 9500 },
    ],
    [{ v: 9000 }, { v: 8500 }, { v: 8000 }],
    [{ v: 300, m: '300', f: '=A1*B1' }, { v: '0012', m: '0012', ct: { t: 'g' } }, null],
    [{ v: 0, m: '0' }, { v: -10, m: '(10.00)' }, null],
  ]);
  ctx.config = { rowhidden: { 1: 0 }, colhidden: { 2: 0 } };
  ctx.luckysheet_select_save = [
    { row: [0, 2], column: [0, 2] },
    { row: [3, 8], column: [0, 4] },
  ];

  expect(calcSelectionInfo(ctx, 'zh')).toEqual({
    count: 6,
    numberC: 5,
    sum: '1490.25',
    min: '-10.00',
    max: '1200.00',
    average: '298.05',
  });
});

test('uses raw numbers for large totals and counts text and logical values without summing them', () => {
  const { ctx } = workbook([
    [
      { v: 200000, m: '200,000.00' },
      { v: 120000, f: '=60000*2', m: '¥120,000' },
    ],
    [{ v: '100', f: '="100"', m: '100', ct: { t: 'n' } }, { v: false }, { m: '说明' }],
  ]);
  ctx.luckysheet_select_save = [{ row: [0, 1], column: [0, 2] }];
  expect(calcSelectionInfo(ctx, 'zh')).toMatchObject({
    count: 5,
    numberC: 2,
    sum: '320000.00',
    average: '160000.00',
  });
  ctx.luckysheet_select_save = [{ row: [1, 1], column: [0, 2] }];
  expect(calcSelectionInfo(ctx, 'zh')).toMatchObject({ count: 3, numberC: 0 });
});

test('uses the saved value type for typed decimals and counts a multi-line text cell once', () => {
  const numeric = { t: 'n', fa: 'General' };
  const data: CellMatrix = [
    [{ v: '1204', ct: numeric }, { v: 4 }, { v: '1e2', ct: numeric }],
    [
      { v: '0012', ct: numeric },
      { v: '1204', ct: { t: 'n', fa: '@' } },
      { v: '1e-999', ct: numeric },
    ],
    [
      { v: '1234567890123456', ct: numeric },
      { ct: { t: 'inlineStr', s: [{ v: '52' }, { v: '\n说明' }] } },
      null,
    ],
  ];
  const before = structuredClone(data);
  const { ctx } = workbook(data);
  ctx.luckysheet_select_save = [{ row: [0, 2], column: [0, 2] }];
  expect(calcSelectionInfo(ctx, 'zh')).toMatchObject({
    count: 8,
    numberC: 3,
    sum: '1308.00',
    average: '436.00',
  });
  expect(data).toEqual(before);
});

test('refreshes the longer range even when its row numbers concatenate like an earlier range', () => {
  const data: CellMatrix = Array.from({ length: 235 }, () => [{ v: 1 }, null]);
  data[1]![1] = { f: '=SUM(A13:A35)', v: 23 };
  data[2]![1] = { f: '=SUM(A2:A235)', v: 234 };

  workbook(data).update(100);

  expect(data[1]?.[1]?.v).toBe(23);
  expect(data[2]?.[1]?.v).toBe(333);
});

test('reuses a numeric range only within the current calculation and preserves dependency order', () => {
  const data: CellMatrix = [
    [{ v: '金额' }, { v: '计算值' }, { v: '合计' }],
    [{ v: 1 }, { f: '=A2+1' }, { f: '=SUM(B2:B4)' }],
    [{ v: 2 }, { f: '=A2+2' }, { f: '=SUM(B2:B4)' }],
    [{ v: 3 }, { f: '=IF(A2>10,A2,0)' }, { f: '=SUM(B2:B4)' }],
  ];
  const book = workbook(data);
  book.update(20);
  expect(data.slice(1).map((row) => row[2]?.v)).toEqual([63, 63, 63]);
  book.update(4);
  expect(data.slice(1).map((row) => row[2]?.v)).toEqual([11, 11, 11]);
});

test('reads repeated and growing sums without scanning every prefix again', () => {
  const length = 200;
  const data: CellMatrix = [[{ v: '金额' }, { v: '累计' }]];
  for (let index = 0; index < length; index++) {
    const end = Math.min(index + 2, 101);
    data.push([{ v: 1 }, { f: '=SUM($A$2:A' + end + ')' }]);
  }
  const book = workbook(data);
  const read = vi.spyOn(book.cache, 'tryGetCellAsNumber');
  book.update(2);
  expect(data.slice(1).map((row) => row[1]?.v)).toEqual(
    Array.from({ length }, (_, i) => Math.min(i + 2, 101)),
  );
  expect(read.mock.calls.length).toBeLessThanOrEqual(length);
});
