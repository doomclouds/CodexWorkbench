import { expect, test } from 'vitest';
import { buildNativeWorkbook, replaceFromNativeWorkbook } from '../../src/data/workbooks/editor.js';
import type { WorkbookChart, WorkbookSheetSnapshot } from '../../src/data/workbooks/index.js';

const chart: WorkbookChart = {
  id: 'balances',
  title: '余额',
  type: 'line',
  source: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 },
  position: { row: 1, column: 3 },
};

const source: WorkbookSheetSnapshot[] = [
  {
    sheetId: 'ledger',
    name: '收支明细',
    columns: [
      { columnId: 'kind', name: '类别' },
      { columnId: 'balance', name: '余额' },
    ],
    rows: [
      { rowId: 'opening', values: ['0005', 8_400] },
      { rowId: 'settlement', values: ['=B2', { formula: '=B2+2500', value: 10_900 }] },
    ],
    nativeJson: JSON.stringify({
      dataVerification: { '1_0': { type: 'dropdown', value1: '收入,支出' } },
      frozen: { type: 'row' },
      config: { columnlen: { '1': 140 } },
      celldata: [{ r: 2, c: 1, v: { ct: { fa: '"¥"#,##0.00', t: 'n' }, bl: 1, ht: 2 } }],
    }),
    charts: [chart],
  },
];

test('keeps typed formulas, literal equals text and display formats when a sheet is reopened', () => {
  const [sheet] = buildNativeWorkbook(source);
  expect(sheet).toMatchObject({
    id: 'ledger',
    config: { columnlen: { '1': 140 } },
    calcChain: [{ r: 2, c: 1, id: 'ledger' }],
  });
  expect(sheet?.celldata?.find(({ r, c }) => r === 1 && c === 0)?.v).toMatchObject({
    v: '0005',
    m: '0005',
    ct: { fa: '@' },
  });
  const literal = sheet?.celldata?.find(({ r, c }) => r === 2 && c === 0)?.v;
  expect(literal).toMatchObject({ v: '=B2', ct: { fa: '@' } });
  expect(literal?.f).toBeUndefined();
  expect(sheet?.celldata?.find(({ r, c }) => r === 2 && c === 1)?.v).toMatchObject({
    v: 10_900,
    f: '=B2+2500',
    m: '¥10,900.00',
  });
});

test('sizes the grid for styled blanks beyond the data without changing the formula chain', () => {
  const [sheet] = buildNativeWorkbook([
    {
      ...source[0]!,
      nativeJson: JSON.stringify({ celldata: [{ r: 80, c: 30, v: { bg: '#eeeeee' } }] }),
    },
  ]);
  expect(sheet).toMatchObject({
    row: 91,
    column: 35,
    calcChain: [{ r: 2, c: 1, id: 'ledger' }],
  });
});

test('saves a native edit with stable IDs and strips content and transient selection from styles', () => {
  const [sheet] = buildNativeWorkbook(source);
  expect(sheet).toBeDefined();
  if (!sheet) {
    return;
  }

  let nextId = 0;
  const result = replaceFromNativeWorkbook(
    source,
    [
      {
        ...sheet,
        luckysheet_select_save: [{ row: [2, 2], column: [1, 1] }],
        celldata: [
          ...(sheet.celldata ?? []),
          { r: 3, c: 2, v: { v: '说明', m: '说明', bg: '#eeeeee' } },
        ],
      },
    ],
    () => 'new-' + String(++nextId),
  ).sheets[0]!;

  expect(result.columns).toEqual([
    { columnId: 'kind', name: '类别' },
    { columnId: 'balance', name: '余额' },
    { columnId: 'new-1', name: '' },
  ]);
  expect(result.rows).toEqual([
    { rowId: 'opening', values: ['0005', 8_400] },
    { rowId: 'settlement', values: ['=B2', { formula: '=B2+2500', value: 10_900 }] },
    { rowId: 'new-2', values: [null, null, '说明'] },
  ]);
  expect(result.charts).toEqual([chart]);
  const saved: unknown = JSON.parse(result.nativeJson ?? '{}');
  expect(saved).toMatchObject({
    celldata: expect.arrayContaining([{ r: 3, c: 2, v: { bg: '#eeeeee' } }]),
    dataVerification: { '1_0': { type: 'dropdown', value1: '收入,支出' } },
  });
  expect(saved).not.toHaveProperty('luckysheet_select_save');
  expect(buildNativeWorkbook([result])[0]?.celldata).toEqual(
    expect.arrayContaining([
      { r: 3, c: 2, v: { bg: '#eeeeee', ct: { fa: '@', t: 's' }, v: '说明', m: '说明' } },
    ]),
  );
});

test('preserves blank cells inside a chart source and refuses to silently flatten a heading formula', () => {
  const [sheet] = buildNativeWorkbook(source);
  if (!sheet) {
    throw new Error('Fixture has no sheet.');
  }

  const widerChart = { ...chart, source: { ...chart.source, endRow: 4, endColumn: 3 } };
  let nextId = 0;
  const createId = () => 'new-' + String(++nextId);
  const [saved] = replaceFromNativeWorkbook(source, [sheet], createId, {
    ledger: [widerChart],
  }).sheets;
  expect(saved?.rows).toHaveLength(4);
  expect(saved?.rows[3]?.values).toEqual([]);
  expect(saved?.columns).toHaveLength(4);
  expect(saved?.charts).toEqual([widerChart]);

  const headingFormula = { ...sheet, celldata: [{ r: 0, c: 0, v: { v: 3, f: '=1+2' } }] };
  expect(() => replaceFromNativeWorkbook(source, [headingFormula], createId)).toThrow(
    '第 1 行用于工作表列名',
  );
});

test('preserves styled blanks, formula order and sparse values across both editor representations', () => {
  const prior = source[0]!;
  const snapshot: WorkbookSheetSnapshot = {
    ...prior,
    rows: [
      { rowId: 'opening', values: [null, { formula: '=1', value: 1 }] },
      { rowId: 'settlement', values: [null, { formula: '=B2', value: 1 }] },
    ],
    nativeJson: JSON.stringify({
      celldata: [
        { r: 2, c: 1, v: { bl: 1 } },
        { r: 1, c: 0, v: { ht: 0 } },
        { r: 2, c: 1, v: { it: 1 } },
      ],
    }),
  };
  const [sheet] = buildNativeWorkbook([snapshot]);
  expect(sheet?.celldata).toHaveLength(5);
  expect(sheet?.celldata?.slice(0, 2)).toEqual([
    { r: 2, c: 1, v: { it: 1, v: 1, m: '1', f: '=B2' } },
    { r: 1, c: 0, v: { ht: 0 } },
  ]);
  expect(sheet?.calcChain).toEqual([
    { r: 2, c: 1, id: prior.sheetId },
    { r: 1, c: 1, id: prior.sheetId },
  ]);

  if (!sheet?.celldata) {
    throw new Error('Missing cell data.');
  }

  const data = [0, 1, 2].map((r) =>
    [0, 1].map((c) => sheet.celldata?.find((item) => item.r === r && item.c === c)?.v ?? null),
  );
  const save = (editor: typeof sheet) =>
    replaceFromNativeWorkbook([snapshot], [editor], () => 'unexpected').sheets[0];
  expect(save({ ...sheet, data })).toEqual(save(sheet));
  expect(save(sheet)?.rows).toEqual(snapshot.rows);
});

test('reuses only immutable ordinary rows while rereading changed cells and nested formatting', () => {
  const stable = [Object.freeze({ v: '保持', bl: 1 })];
  const value = { v: '旧值' };
  const mutable = [value];
  const format = { t: 'n', fa: '0.0' };
  const formatted = [Object.freeze({ v: 7, ct: format })];
  const run = { v: '换行前' };
  const inline = [Object.freeze({ ct: Object.freeze({ t: 'inlineStr', fa: '@', s: [run] }) })];
  for (const row of [stable, mutable, formatted, inline]) {
    Object.freeze(row);
  }
  const sheet = {
    id: 'edited',
    name: '值与格式',
    data: [[{ v: '名称' }], stable, mutable, formatted, inline],
    config: { columnlen: { 0: 100 } },
  };
  let id = 0;
  const createId = () => 'id' + ++id;
  const first = replaceFromNativeWorkbook([], [sheet], createId).sheets[0]!;
  value.v = '新值';
  format.fa = '0.00';
  run.v = '换行后\n下一行';
  sheet.config.columnlen[0] = 230;
  const second = replaceFromNativeWorkbook([first], [sheet], createId).sheets[0]!;
  expect(second.rows[0]?.values).toBe(first.rows[0]?.values);
  expect(second.rows.map(({ values }) => values[0])).toEqual(['保持', '新值', 7, '换行后\n下一行']);
  expect(JSON.parse(second.nativeJson!)).toMatchObject({
    config: { columnlen: { 0: 230 } },
    celldata: [
      { r: 1, c: 0, v: { bl: 1 } },
      { r: 3, c: 0, v: { ct: { fa: '0.00' } } },
      { r: 4, c: 0, v: { ct: { t: 'inlineStr' } } },
    ],
  });
  expect(first.rows[1]?.values).toEqual(['旧值']);
  expect(first.nativeJson).toContain('"fa":"0.0"');
});

test('keeps sparse row positions, false, zero and formula caches when saving frozen editor rows', () => {
  const ordinary = [Object.freeze({ v: false, m: 'false' }), null, Object.freeze({ v: 0, m: '0' })];
  const calculated = [null, Object.freeze({ f: '=C2+1', v: 1, m: '1' })];
  const styled = [null, Object.freeze({ bl: 1 })];
  for (const row of [ordinary, calculated, styled]) {
    Object.freeze(row);
  }
  const sheet = {
    id: 'sparse',
    name: '疏行',
    data: [[{ v: '标记' }], ordinary, [], styled, [], calculated],
  };
  let nextId = 0;
  const first = replaceFromNativeWorkbook([], [sheet], () => 'id' + ++nextId).sheets[0]!;
  const second = replaceFromNativeWorkbook([first], [sheet], () => 'unexpected').sheets[0]!;
  expect(second).toEqual(first);
  expect(second.rows.map(({ values }) => values)).toEqual([
    [false, null, 0],
    [],
    [],
    [],
    [null, { formula: '=C2+1', value: 1 }],
  ]);
  expect(JSON.parse(second.nativeJson!)).toEqual({ celldata: [{ r: 3, c: 1, v: { bl: 1 } }] });
  expect(second.rows[0]?.values).toBe(first.rows[0]?.values);
  expect(second.rows[4]?.values).not.toBe(first.rows[4]?.values);
});

test('consecutive edits keep exact styles and refresh layout on changes to data, format or settings', () => {
  function row(v: number, bl: number) {
    const cells = [Object.freeze({ v, bl, ct: Object.freeze({ fa: '0.00', t: 'n' }) })];
    Object.freeze(cells);
    return cells;
  }
  const sheet = {
    id: 'amounts',
    name: '金额',
    data: [row(1, 1), row(10, 0), row(20, 1)],
    config: { columnlen: { 0: 150 } },
  };
  let next = 0;
  const createId = () => 'id' + ++next;
  const initial = replaceFromNativeWorkbook([], [sheet], createId).sheets[0]!;
  function save(prior: WorkbookSheetSnapshot) {
    const actual = replaceFromNativeWorkbook([prior], [sheet], createId).sheets[0]!;
    const fresh = replaceFromNativeWorkbook([{ ...prior }], [sheet], createId).sheets[0]!;
    expect(actual).toEqual(fresh);
    return actual;
  }

  sheet.data[1] = row(11, 0);
  const first = save(initial);
  expect(first.rows[0]?.values).toEqual([11]);
  expect(first.nativeJson).toBe(initial.nativeJson);
  sheet.data[2] = row(21, 1);
  const second = save(first);
  expect(second.nativeJson).toBe(initial.nativeJson);
  sheet.data[1] = row(11, 1);
  const bold = save(second);
  expect(bold.nativeJson).not.toBe(initial.nativeJson);
  sheet.config.columnlen[0] = 220;
  const wide = save(bold);
  expect(wide.nativeJson).not.toBe(bold.nativeJson);
  sheet.data[1] = row(12, 0);
  sheet.data[2] = row(22, 0);
  expect(save(wide).nativeJson).not.toBe(wide.nativeJson);
});

test('recomputes positions when frozen rows move, disappear, return or enter another sheet', () => {
  const title = [{ v: '名称' }];
  const first = [Object.freeze({ v: '甲', bl: 1 })];
  const second = [Object.freeze({ v: '乙', it: 1 })];
  Object.freeze(first);
  Object.freeze(second);
  const original = { id: 'order', name: '顺序', data: [title, first, second] };
  let id = 0;
  const createId = () => 'id' + ++id;
  const [before] = replaceFromNativeWorkbook([], [original], createId).sheets;
  const [moved] = replaceFromNativeWorkbook(
    [before!],
    [{ ...original, data: [title, second, first] }],
    createId,
  ).sheets;
  expect(moved?.rows.map(({ values }) => values[0])).toEqual(['乙', '甲']);
  expect(JSON.parse(moved!.nativeJson!).celldata).toEqual([
    { r: 1, c: 0, v: { it: 1 } },
    { r: 2, c: 0, v: { bl: 1 } },
  ]);
  const deleted = replaceFromNativeWorkbook(
    [moved!],
    [{ ...original, data: [title, first] }],
    createId,
  ).sheets[0]!;
  expect(deleted.rows[1]?.values).toEqual([]);
  expect(JSON.parse(deleted.nativeJson!).celldata).toHaveLength(1);
  const restored = replaceFromNativeWorkbook([deleted], [original], createId).sheets[0]!;
  expect(restored).toEqual(before);
  const another = replaceFromNativeWorkbook([restored], [{ ...original, id: 'other' }], createId)
    .sheets[0]!;
  expect(another.rows[0]?.rowId).not.toBe(restored.rows[0]?.rowId);
  expect(another.rows[0]?.values).not.toBe(restored.rows[0]?.values);
});

test('restores native numeric strings as numbers without changing explicit text or leading zeroes', () => {
  const [sheet] = replaceFromNativeWorkbook(
    [],
    [
      {
        name: '金额',
        celldata: [
          { r: 1, c: 0, v: { v: '2500', ct: { fa: 'General', t: 'n' } } },
          { r: 1, c: 1, v: { v: '0.50', ct: { fa: '"¥"#,##0.00', t: 'n' } } },
          { r: 1, c: 2, v: { v: '0092', ct: { fa: 'General', t: 'n' } } },
          { r: 1, c: 3, v: { v: '2500', ct: { fa: '@', t: 's' } } },
          { r: 1, c: 4, v: { v: '1234567890123456', ct: { fa: 'General', t: 'n' } } },
          { r: 1, c: 5, v: { v: '1e2', ct: { fa: 'General', t: 'n' } } },
          { r: 1, c: 6, v: { v: '1e-999', ct: { fa: 'General', t: 'n' } } },
        ],
      },
    ],
    () => 'new',
  ).sheets;
  expect(sheet?.rows[0]?.values).toEqual([
    2500,
    0.5,
    '0092',
    '2500',
    '1234567890123456',
    100,
    '1e-999',
  ]);
});

test('saves multiline native text and reapplies inline formatting to the current scalar', () => {
  const prior = source[0]!;
  const [sheet] = replaceFromNativeWorkbook(
    source,
    [
      {
        id: prior.sheetId,
        name: prior.name,
        celldata: [
          {
            r: 1,
            c: 0,
            v: {
              bl: 1,
              ct: {
                fa: '@',
                t: 'inlineStr',
                s: [
                  { v: '第一行\r\n', fc: '#165442' },
                  { v: '第二行 😊', it: 1 },
                ],
              },
            },
          },
          { r: 2, c: 0, v: { v: '导入原值\r\n保持行尾', ct: { fa: '@', t: 'inlineStr' } } },
        ],
      },
    ],
    () => 'new',
  ).sheets;

  if (!sheet) {
    throw new Error('Fixture has no sheet.');
  }

  expect(sheet.rows[0]?.values[0]).toBe('第一行\n第二行 😊');
  expect(sheet.rows[1]?.values[0]).toBe('导入原值\r\n保持行尾');
  expect(sheet.nativeJson).not.toContain('第一行');
  expect(sheet.nativeJson).not.toContain('第二行');
  const [native] = buildNativeWorkbook([sheet]);
  expect(native?.celldata?.find(({ r, c }) => r === 1 && c === 0)?.v).toMatchObject({
    bl: 1,
    ct: {
      s: [
        { v: '第一行\n', fc: '#165442' },
        { v: '第二行 😊', it: 1 },
      ],
    },
  });
  expect(native?.celldata?.find(({ r, c }) => r === 2 && c === 0)?.v).toMatchObject({
    v: '导入原值\r\n保持行尾',
    ct: { fa: '@', t: 's' },
  });

  const [updated] = buildNativeWorkbook([
    {
      ...sheet,
      rows: [
        { rowId: 'opening', values: ['换成 👩🏽‍💻\n新文字又加长了一点'] },
        { rowId: 'settlement', values: [52] },
      ],
    },
  ]);
  expect(updated?.celldata?.find(({ r, c }) => r === 1 && c === 0)?.v).toMatchObject({
    ct: {
      s: [{ v: '换成 👩🏽‍💻', fc: '#165442' }, { v: '\n新文字又', it: 1 }, { v: '加长了一点' }],
    },
  });
  const number = updated?.celldata?.find(({ r, c }) => r === 2 && c === 0)?.v;
  expect(number?.v).toBe(52);
  expect(number?.ct).toBeUndefined();
});
