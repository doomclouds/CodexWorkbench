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
