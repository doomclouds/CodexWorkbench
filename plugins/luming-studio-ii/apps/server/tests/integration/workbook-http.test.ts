import assert from 'node:assert/strict';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  WorkbookBatchEditSchema,
  WorkbookBorderLine,
  WorkbookBorderPreset,
  WorkbookChartType,
  WorkbookDimensionAxis,
  WorkbookExportFormat,
  WorkbookHorizontalAlign,
  WorkbookLifecycleAction,
  WorkbookNumberFormatKind,
  WorkbookService,
  WorkbookVerticalAlign,
  WorkbookWrap,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { expect, test } from 'vitest';
import { callWhiteboard, sendWhiteboardRequest } from '../support/whiteboard-client.js';
import { emulateWorkbookRevisionsWithoutTimestamps } from '../support/whiteboard-database.js';
import { replaceWorkbookRevision } from '../support/workbook-revision.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const methods = WorkbookService.method;
const owner = 'protocol-editor';

function text(value: string) {
  return { value: { case: 'text' as const, value } };
}

const protocolInput = {
  commandId: 'create-protocol-book',
  title: '通讯协议手册',
  sheets: [
    {
      name: '用例字段',
      columnNames: ['编号', '说明', '必填'],
      rows: [
        {
          values: [
            text('0007'),
            text('旧说明'),
            { value: { case: 'boolean' as const, value: false } },
          ],
        },
        {
          values: [
            text('0025'),
            text('其他字段'),
            { value: { case: 'boolean' as const, value: true } },
          ],
        },
      ],
    },
    { name: '指令应用', columnNames: ['命令'], rows: [{ values: [text('结束联调')] }] },
  ],
};

async function createProtocolWorkbook() {
  const { workbook } = await callWhiteboard(
    server.address,
    owner,
    methods.createWorkbook,
    protocolInput,
  );
  assert.ok(workbook);
  const first = workbook.sheets[0];
  assert.ok(first);
  const range = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId: workbook.workbookId,
    sheetId: first.sheetId,
  });

  return { workbook, range };
}

test('range reads preserve blank positions, false and zero across rows of different lengths', async () => {
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'sparse-book',
    title: '稀疏工作簿',
    sheets: [
      {
        name: '记录',
        columnNames: ['编号', '备注', '启用', '数量', '来源'],
        rows: [
          {
            values: [
              text('001'),
              {},
              { value: { case: 'boolean', value: false } },
              { value: { case: 'number', value: 0 } },
            ],
          },
          { values: [text('002')] },
        ],
      },
    ],
  });
  assert.ok(workbook);
  const range = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId: workbook.workbookId,
    sheetId: workbook.sheets[0]!.sheetId,
    columnOffset: 1,
    columnLimit: 4,
  });
  expect(range.rows.map(({ values }) => values.map(({ value }) => value.value))).toEqual([
    [undefined, false, 0, undefined],
    [undefined, undefined, undefined, undefined],
  ]);
});

test('keeps 128-column rows intact when the UTF-8 page budget requires a shorter page', async () => {
  const row = (label: string) => ({
    values: Array.from({ length: 128 }, (_, column) => text(label.repeat(1500) + column)),
  });
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'wide-book',
    title: '宽表',
    sheets: [
      {
        name: '资料',
        columnNames: Array.from({ length: 128 }, (_, column) => '列' + column),
        rows: [row('甲'), row('乙')],
      },
    ],
  });
  assert.ok(workbook);
  const request = {
    workbookId: workbook.workbookId,
    revision: workbook.revision,
    sheetId: workbook.sheets[0]!.sheetId,
    rowLimit: 200,
    columnLimit: 128,
  };
  const first = await callWhiteboard(server.address, owner, methods.readWorkbookRange, request);
  expect(first.totalRows).toBe(2);
  expect(first.rows).toHaveLength(1);
  expect(first.nextRowOffset).toBe(1);
  const last = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    ...request,
    rowOffset: first.nextRowOffset,
  });
  expect(last.rows).toHaveLength(1);
  expect(last.nextRowOffset).toBeUndefined();
  expect(first.rows[0]?.values[127]?.value.value).toBe('甲'.repeat(1500) + '127');
  expect(last.rows[0]?.values[127]?.value.value).toBe('乙'.repeat(1500) + '127');
});

test('rechecks ownership, external revision changes and trash state between range reads', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId, revision, entryVersion } = workbook;
  const request = { workbookId, revision, sheetId: range.sheetId, rowLimit: 1, columnLimit: 1 };
  const read = () => callWhiteboard(server.address, owner, methods.readWorkbookRange, request);
  const status = async (actor: string) =>
    (await sendWhiteboardRequest(server.address, actor, methods.readWorkbookRange, request)).status;
  expect((await read()).rows[0]?.values[0]).toMatchObject(text('0007'));
  expect(await status('another-owner')).toBe(404);
  replaceWorkbookRevision(server.databasePath, workbookId, '0029');
  const reread = await read();
  expect(reread.rows[0]?.values[0]).toMatchObject(text('0029'));
  expect(reread.rows[0]?.rowId).toBe(range.rows[0]?.rowId);
  await callWhiteboard(server.address, owner, methods.manageWorkbook, {
    workbookId,
    commandId: 'trash-between-reads',
    expectedEntryVersion: entryVersion,
    operation: { case: 'lifecycle', value: WorkbookLifecycleAction.TRASH },
  });
  expect(await status(owner)).toBe(404);
});

test('validates stored formula results as well as plain row values on every revision read', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId } = workbook;
  const request = { workbookId, sheetId: range.sheetId };
  replaceWorkbookRevision(server.databasePath, workbookId, { formula: '=1-1', value: 0 });
  const mixed = await callWhiteboard(server.address, owner, methods.readWorkbookRange, request);
  expect(mixed.rows[0]?.values[0]).toMatchObject({
    formula: '=1-1',
    value: { case: 'number', value: 0 },
  });

  replaceWorkbookRevision(server.databasePath, workbookId, {
    formula: '=1=2',
    value: false,
    extra: 1,
  });
  const normalized = await callWhiteboard(
    server.address,
    owner,
    methods.readWorkbookRange,
    request,
  );
  expect(normalized.rows[0]?.values[0]).toMatchObject({
    formula: '=1=2',
    value: { case: 'boolean', value: false },
  });

  for (const invalid of [
    [],
    { formula: '=1-1', value: {} },
    { value: false },
    { formula: 1, value: 0 },
    { formula: '=1', extra: 0 },
  ]) {
    replaceWorkbookRevision(server.databasePath, workbookId, invalid);
    const response = await sendWhiteboardRequest(
      server.address,
      owner,
      methods.readWorkbookRange,
      request,
    );
    expect(response.status).toBe(500);
  }
});

test('invalidates a range read before writing over a revision changed by another connection', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId, revision: expectedRevision } = workbook;
  const { sheetId, rows, columns } = range;
  expect(rows[0]?.values[0]?.value.value).toBe('0007');
  replaceWorkbookRevision(server.databasePath, workbookId, 'external');
  const cell = { rowId: rows[0]!.rowId, columnId: columns[1]!.columnId, value: text('改动') };
  await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    workbookId,
    expectedRevision,
    commandId: 'write-newer-revision',
    operation: { case: 'setCells', value: { sheetId, cells: [cell] } },
  });
  const current = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId,
  });
  expect(current.revision).toBe(1n);
  expect(current.rows[0]?.values.map((v) => v.value.value)).toEqual(['external', '改动', false]);
});

test('keeps canonical row identities across partial reads, retries, and restart', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId } = workbook;
  expect(workbook.sheets.map(({ name }) => name)).toEqual(['用例字段', '指令应用']);
  expect(range.rows.map(({ values }) => values.map(({ value }) => value.value))).toEqual([
    ['0007', '旧说明', false],
    ['0025', '其他字段', true],
  ]);
  const firstRow = range.rows[0];
  const description = range.columns[1];
  assert.ok(firstRow && description);
  const update = {
    workbookId,
    commandId: 'edit-one-cell',
    expectedRevision: workbook.revision,
    operation: {
      case: 'setCells' as const,
      value: {
        sheetId: range.sheetId,
        cells: [{ rowId: firstRow.rowId, columnId: description.columnId, value: text('新说明') }],
      },
    },
  };
  const saved = await callWhiteboard(server.address, owner, methods.updateWorkbook, update);
  expect(saved.workbook?.revision).toBe(1n);
  await server.restart();
  const replay = await callWhiteboard(server.address, owner, methods.updateWorkbook, update);
  expect(replay).toEqual(saved);
  const repeatedCreate = await callWhiteboard(
    server.address,
    owner,
    methods.createWorkbook,
    protocolInput,
  );
  expect(repeatedCreate.workbook).toEqual(workbook);
  const latest = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId: range.sheetId,
    rowLimit: 1,
    columnOffset: 1,
    columnLimit: 1,
  });
  expect(latest.revision).toBe(1n);
  expect(latest.nextRowOffset).toBe(1);
  expect(latest.rows).toMatchObject([{ rowId: firstRow.rowId, values: [text('新说明')] }]);
  const previous = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId: range.sheetId,
    revision: 0n,
  });
  expect(previous).toEqual(range);
  const exported = await callWhiteboard(server.address, owner, methods.exportWorkbook, {
    workbookId,
    revision: 1n,
  });
  expect(exported.fileName).toBe('通讯协议手册.xlsx');
  expect([...exported.content.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  const historicalExport = await callWhiteboard(server.address, owner, methods.exportWorkbook, {
    workbookId,
    revision: 0n,
  });
  expect(historicalExport.content).not.toEqual(exported.content);
  const unspecifiedExport = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.exportWorkbook,
    {
      workbookId,
    },
  );
  expect(unspecifiedExport.status).toBe(400);
});

test('exports the requested workbook snapshot as standalone HTML for its owner', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId } = workbook;
  await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    workbookId,
    commandId: 'rename-for-html-export',
    expectedRevision: 0n,
    operation: { case: 'renameSheet', value: { sheetId: range.sheetId, name: '新版工作表' } },
  });

  const input = { workbookId, revision: 0n, format: WorkbookExportFormat.HTML };
  const file = await callWhiteboard(server.address, owner, methods.exportWorkbook, input);
  const html = new TextDecoder('utf-8', { fatal: true }).decode(file.content);
  expect(file.fileName).toBe('通讯协议手册.html');
  expect(html).toContain('<h2>用例字段</h2>');
  expect(html).toContain('<h2>指令应用</h2>');
  expect(html).toContain('0007');
  expect(html).toContain('保存版本 r0');
  expect(html).not.toContain('新版工作表');

  const wrongOwner = await sendWhiteboardRequest(
    server.address,
    'another-owner',
    methods.exportWorkbook,
    input,
  );
  expect(wrongOwner.status).toBe(404);

  const invalidFormat = await sendWhiteboardRequest(server.address, owner, methods.exportWorkbook, {
    ...input,
    format: 93 as WorkbookExportFormat,
  });
  expect(invalidFormat.status).toBe(400);
});

test('keeps the wide sparse workbook layout compact without dropping data rows', async () => {
  const columnNames = Array.from({ length: 128 }, (_, index) => '列 ' + (index + 1));
  const rows = Array.from({ length: 10_000 }, () => ({ values: [] }));
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    title: '稀疏工作簿',
    commandId: 'create-sparse-html-workbook',
    sheets: [{ name: '稀疏表', columnNames, rows }],
  });
  assert.ok(workbook);

  const file = await callWhiteboard(server.address, owner, methods.exportWorkbook, {
    workbookId: workbook.workbookId,
    revision: workbook.revision,
    format: WorkbookExportFormat.HTML,
  });
  const html = new TextDecoder().decode(file.content);
  expect(file.content.byteLength).toBeLessThan(1024 * 1024);
  expect(html.match(/<col style=/gu)?.length).toBe(128);
  expect(html.match(/colspan="128"/gu)?.length).toBe(10_000);
});

test('returns 413 when an HTML export would exceed 32 MiB', async () => {
  const value = text("'".repeat(32_760));
  const rows = Array.from({ length: 180 }, () => ({ values: [value] }));
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    title: '转义后超限',
    commandId: 'create-large-html-workbook',
    sheets: [{ name: '大文本', columnNames: ['字段'], rows }],
  });
  assert.ok(workbook);

  const download = await sendWhiteboardRequest(server.address, owner, methods.exportWorkbook, {
    workbookId: workbook.workbookId,
    revision: workbook.revision,
    format: WorkbookExportFormat.HTML,
  });
  expect(download.status).toBe(413);
});

test('pages stored revisions in descending order after upgrading a pre-history workbook', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId } = workbook;
  emulateWorkbookRevisionsWithoutTimestamps(server.databasePath);
  await server.restart();

  const operation = {
    case: 'renameSheet' as const,
    value: { sheetId: range.sheetId, name: '更新后的工作表' },
  };
  await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    workbookId,
    commandId: 'save-after-history-upgrade',
    expectedRevision: 0n,
    operation,
  });
  const latest = await callWhiteboard(server.address, owner, methods.listWorkbookRevisions, {
    workbookId,
    pageSize: 1,
  });
  expect(latest.latestRevision).toBe(1n);
  expect(latest.revisions.map(({ revision }) => revision)).toEqual([1n]);
  expect(latest.revisions[0]?.updatedAtMillis).toBeGreaterThan(0n);
  expect(latest.nextBeforeRevision).toBe(1n);

  const earlier = await callWhiteboard(server.address, owner, methods.listWorkbookRevisions, {
    workbookId,
    beforeRevision: latest.nextBeforeRevision,
    pageSize: 1,
  });
  expect(earlier.latestRevision).toBe(1n);
  expect(earlier.revisions.map(({ revision }) => revision)).toEqual([0n]);
  expect(earlier.revisions[0]?.updatedAtMillis).toBeUndefined();
  expect(earlier.nextBeforeRevision).toBeUndefined();
  const original = await callWhiteboard(server.address, owner, methods.getWorkbook, {
    workbookId,
    revision: 0n,
  });
  expect(original.workbook?.sheets[0]?.name).toBe('用例字段');

  expect(
    (
      await sendWhiteboardRequest(server.address, 'outsider', methods.listWorkbookRevisions, {
        workbookId,
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, methods.listWorkbookRevisions, {
        workbookId,
        pageSize: 101,
      })
    ).status,
  ).toBe(400);
});

test('rejects an invalid edit atomically and stale or cross-owner reads fail', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId, revision } = workbook;
  const firstRow = range.rows[0];
  const description = range.columns[1];
  assert.ok(firstRow && description);
  const validCell = {
    rowId: firstRow.rowId,
    columnId: description.columnId,
    value: text('这次不该保存'),
  };
  const update = {
    workbookId,
    commandId: 'atomic-edit',
    expectedRevision: revision,
    operation: {
      case: 'setCells' as const,
      value: { sheetId: range.sheetId, cells: [validCell, { ...validCell, rowId: 'missing-row' }] },
    },
  };
  const invalid = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.updateWorkbook,
    update,
  );
  expect(invalid.status).toBe(404);
  const afterFailure = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId: range.sheetId,
  });
  expect(afterFailure).toEqual(range);

  const clear = {
    ...update,
    operation: {
      case: 'setCells' as const,
      value: {
        sheetId: range.sheetId,
        cells: [{ rowId: firstRow.rowId, columnId: description.columnId }],
      },
    },
  };
  const saved = await callWhiteboard(server.address, owner, methods.updateWorkbook, clear);
  expect(saved.workbook?.revision).toBe(1n);
  const cleared = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId: range.sheetId,
    columnOffset: 1,
    columnLimit: 1,
  });
  expect(cleared.rows[0]?.values[0]?.value.case).toBeUndefined();
  const stale = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
    ...clear,
    commandId: 'stale-edit',
  });
  expect(stale.status).toBe(409);
  const reused = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
    ...clear,
    expectedRevision: 1n,
  });
  expect(reused.status).toBe(409);
  const other = await sendWhiteboardRequest(server.address, 'visitor', methods.getWorkbook, {
    workbookId,
  });
  expect(other.status).toBe(404);
});

test('requires Excel-compatible unique sheet names on create and rename', async () => {
  const invalid = await sendWhiteboardRequest(server.address, owner, methods.createWorkbook, {
    ...protocolInput,
    sheets: [{ name: 'Protocol/1', columnNames: ['字段'] }],
  });
  expect(invalid.status).toBe(400);
  const created = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    ...protocolInput,
    sheets: [
      { name: 'Protocol', columnNames: ['字段'] },
      { name: 'Metadata', columnNames: ['字段'] },
    ],
  });
  const { workbook } = created;
  assert.ok(workbook);
  const last = workbook.sheets[1];
  assert.ok(last);
  const duplicate = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
    workbookId: workbook.workbookId,
    commandId: 'rename-duplicate-sheet',
    expectedRevision: 0n,
    operation: { case: 'renameSheet', value: { sheetId: last.sheetId, name: 'protocol' } },
  });
  expect(duplicate.status).toBe(400);
});

function number(value: number) {
  return { value: { case: 'number' as const, value } };
}

async function spreadsheetInput() {
  const { workbook, range } = await createProtocolWorkbook();
  const { sheetId } = range;
  const rows = range.rows.map(({ rowId }, index) => ({
    rowId,
    values: [
      number(index === 0 ? 2000 : 50),
      text('=B2+1'),
      { formula: '=SUM(A2:A3)', ...number(9999) },
    ],
  }));
  const nativeJson = JSON.stringify({
    celldata: [
      { r: 1, c: 0, v: { ct: { fa: '¥#,##0.00', t: 'n' } } },
      { r: 1, c: 1, v: { ct: { fa: '@', t: 'inlineStr', s: [{ length: 5, it: 1 }] } } },
    ],
    frozen: { type: 'row' },
  });
  const chart = {
    id: 'line-ledger',
    title: '收支变化',
    type: WorkbookChartType.LINE,
    source: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 },
    position: { row: 0, column: 4 },
  };
  const sheet = {
    sheetId,
    name: '收支明细',
    columns: range.columns,
    rows,
    nativeJson,
    charts: [chart],
  };
  const update = {
    workbookId: workbook.workbookId,
    commandId: 'set-sheet-formulas',
    expectedRevision: workbook.revision,
    includePresentation: true,
    operation: { case: 'replaceSheets' as const, value: { sheets: [sheet] } },
  };

  return { update, sheet, range };
}

test('rejects non-finite formula caches before matching a replay with a blank cache', async () => {
  const { update, sheet } = await spreadsheetInput();
  const save = (value?: number) => {
    const rows = sheet.rows.map(({ rowId }) => ({
      rowId,
      values: [{ formula: '=1+1', ...(value === undefined ? {} : number(value)) }],
    }));

    return sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
      ...update,
      operation: { case: 'replaceSheets', value: { sheets: [{ ...sheet, rows }] } },
    });
  };
  expect((await save()).status).toBe(200);
  for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect((await save(invalid)).status).toBe(400);
  }
  expect((await save()).status).toBe(200);
  const head = await callWhiteboard(server.address, owner, methods.getWorkbook, {
    workbookId: update.workbookId,
  });
  expect(head.workbook?.revision).toBe(1n);
});

test('keeps formula results and presentation in the saved revision after an ordinary cell write', async () => {
  const { update, sheet, range } = await spreadsheetInput();
  const { workbookId } = update;
  const save = () => callWhiteboard(server.address, owner, methods.updateWorkbook, update);
  const first = await save();
  const read = (revision?: bigint) =>
    callWhiteboard(server.address, owner, methods.readWorkbookRange, {
      workbookId,
      sheetId: sheet.sheetId,
      revision,
    });
  expect(first.workbook?.revision).toBe(1n);
  expect(first.workbook?.sheets[0]).toMatchObject({
    nativeJson: sheet.nativeJson,
    charts: sheet.charts,
  });
  const before = await read();
  expect(before.rows[0]).toMatchObject({
    rowId: range.rows[0]?.rowId,
    values: [number(2000), text('=B2+1'), { formula: '=SUM(A2:A3)', ...number(2050) }],
  });
  const { rowId } = sheet.rows[0]!;
  const { columnId } = sheet.columns[0]!;
  const later = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    workbookId,
    commandId: 'change-tail-payment',
    expectedRevision: 1n,
    includePresentation: true,
    operation: {
      case: 'setCells',
      value: { sheetId: sheet.sheetId, cells: [{ rowId, columnId, value: number(2500) }] },
    },
  });
  expect(later.workbook?.revision).toBe(2n);
  expect(later.workbook?.sheets[0]).toMatchObject({
    nativeJson: sheet.nativeJson,
    charts: sheet.charts,
  });
  const summary = await callWhiteboard(server.address, owner, methods.getWorkbook, { workbookId });
  expect(summary.workbook?.sheets[0]?.nativeJson).toBeUndefined();
  expect(summary.workbook?.sheets[0]?.charts).toEqual([]);
  await server.restart();
  expect(await save()).toEqual(first);
  const latest = await read();
  expect(latest.revision).toBe(2n);
  expect(latest.rows[0]?.values[2]).toMatchObject({ formula: '=SUM(A2:A3)', ...number(2550) });
  expect(await read(1n)).toEqual(before);
});

test('rejects duplicate stable identities, formula ambiguity and unsupported presentation atomically', async () => {
  const { update, sheet } = await spreadsheetInput();
  const invalidInlineFormats = [
    { t: 'inlineStr', s: [{ length: 4, v: 'stale text' }] },
    { t: 'inlineStr', s: [{ length: 0 }] },
    { t: 'inlineStr', s: [{ length: 2.5 }] },
    { t: 's', s: [{ length: 4 }] },
  ];
  const mutations = [
    { ...sheet, rows: [sheet.rows[0]!, sheet.rows[0]!] },
    {
      ...sheet,
      charts: [{ ...sheet.charts[0]!, source: { ...sheet.charts[0]!.source, endRow: 99 } }],
    },
    {
      ...sheet,
      nativeJson: JSON.stringify({ images: [{ src: 'https://example.org/image.png' }] }),
    },
    { ...sheet, nativeJson: '{"config":{"rowlen":{"__proto__":{}}}}' },
    ...invalidInlineFormats.map((ct) => ({
      ...sheet,
      nativeJson: JSON.stringify({ celldata: [{ r: 1, c: 0, v: { ct } }] }),
    })),
    { ...sheet, rows: [{ rowId: sheet.rows[0]!.rowId, values: [{ formula: 'SUM(A2:A3)' }] }] },
  ];

  for (const candidate of mutations) {
    const result = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
      ...update,
      operation: { case: 'replaceSheets', value: { sheets: [candidate] } },
    });
    expect(result.status).toBe(400);
  }

  const head = await callWhiteboard(server.address, owner, methods.getWorkbook, {
    workbookId: update.workbookId,
  });
  expect(head.workbook?.revision).toBe(0n);
  const saved = await callWhiteboard(server.address, owner, methods.updateWorkbook, update);
  expect(saved.workbook?.revision).toBe(1n);
});

test('persists fractional chart anchors across revisions and restart without moving other charts', async () => {
  const { update, sheet } = await spreadsheetInput();
  const sourceChart = sheet.charts[0]!;
  const otherChart = {
    ...sourceChart,
    id: 'other-chart',
    position: { row: 3, column: 5 },
  };
  const initialCharts = [sourceChart, otherChart];
  const legacy = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    ...update,
    operation: { case: 'replaceSheets', value: { sheets: [{ ...sheet, charts: initialCharts }] } },
  });
  expect(legacy.workbook?.revision).toBe(1n);
  expect(legacy.workbook?.sheets[0]?.charts[0]?.position?.offsetX).toBeUndefined();
  expect(legacy.workbook?.sheets[0]?.charts[0]?.position?.offsetY).toBeUndefined();
  const moved = { ...sourceChart, position: { row: 4, column: 7, offsetX: 27.5, offsetY: 18.25 } };
  const anchors = [moved, otherChart];
  const move = {
    ...update,
    commandId: 'move-chart-anchor',
    expectedRevision: 1n,
    operation: {
      case: 'replaceSheets' as const,
      value: { sheets: [{ ...sheet, charts: anchors }] },
    },
  };

  for (const offsetX of [-1, Number.NaN, Number.POSITIVE_INFINITY, 8192.01]) {
    const invalid = [{ ...moved, position: { ...moved.position, offsetX } }, otherChart];
    const result = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
      ...move,
      operation: { case: 'replaceSheets', value: { sheets: [{ ...sheet, charts: invalid }] } },
    });
    expect(result.status).toBe(400);
  }

  const current = await callWhiteboard(server.address, owner, methods.updateWorkbook, move);
  expect(current.workbook?.revision).toBe(2n);
  expect(current.workbook?.sheets[0]?.charts).toMatchObject(anchors);
  await server.restart();
  const read = async (revision?: bigint) => {
    const { workbook } = await callWhiteboard(server.address, owner, methods.getWorkbook, {
      workbookId: update.workbookId,
      includePresentation: true,
      revision,
    });

    return workbook;
  };
  const previous = await read(1n);
  expect(previous?.revision).toBe(1n);
  expect(previous?.sheets).toEqual(legacy.workbook?.sheets);
  expect(await read()).toEqual(current.workbook);
  expect(await callWhiteboard(server.address, owner, methods.updateWorkbook, move)).toEqual(
    current,
  );
  const stale = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
    ...move,
    commandId: 'stale-chart-anchor',
  });
  expect(stale.status).toBe(409);
  expect(await read()).toEqual(current.workbook);
});

test('applies typed workbook commands together, preserving unrelated identities and all-or-nothing revisions', async () => {
  const { workbook, range } = await createProtocolWorkbook();
  const { workbookId } = workbook;
  const { sheetId } = range;
  const summary = workbook.sheets[1]!;
  const chart = {
    id: 'account-trend',
    title: '余额变化',
    type: WorkbookChartType.LINE,
    source: { startRow: 6, endRow: 7, startColumn: 0, endColumn: 4 },
    position: { row: 2, column: 6, offsetX: 5.25, offsetY: 8.5 },
  };
  const edits: MessageInitShape<typeof WorkbookBatchEditSchema>[] = [
    {
      sheetId,
      operation: {
        case: 'validation',
        value: {
          address: 'B7:B8',
          operation: { case: 'list', value: { values: ['收入', '支出'] } },
        },
      },
    },
    {
      sheetId,
      operation: {
        case: 'writeRange',
        value: {
          address: 'A7:E9',
          rows: [
            { values: [text('前期余额'), text('收入'), {}, number(0), number(8400)] },
            {
              values: [text('验收尾款'), text('收入'), {}, number(2500), { formula: '=E7+D8-C8' }],
            },
            {
              values: [
                text('合计'),
                {},
                number(3100),
                { formula: '=SUM(D7:D8)+11500' },
                { formula: '=E8' },
              ],
            },
          ],
        },
      },
    },
    {
      sheetId,
      operation: {
        case: 'formatRange',
        value: {
          address: 'D8:E9',
          style: {
            numberFormat: { kind: WorkbookNumberFormatKind.CURRENCY, decimalPlaces: 2 },
            fontFamily: 'Arial',
            fontSize: 14,
            bold: true,
            italic: true,
            underline: false,
            textColor: '#214365',
            fillColor: '#d2e3f0',
            horizontalAlign: WorkbookHorizontalAlign.RIGHT,
            verticalAlign: WorkbookVerticalAlign.BOTTOM,
            wrap: WorkbookWrap.WRAP,
            border: {
              preset: WorkbookBorderPreset.ALL,
              lineStyle: WorkbookBorderLine.DASHED,
              color: '#b45f06',
            },
          },
        },
      },
    },
    {
      sheetId: summary.sheetId,
      operation: {
        case: 'writeRange',
        value: { address: 'A2', rows: [{ values: [{ formula: "='用例字段'!E9" }] }] },
      },
    },
    { sheetId, operation: { case: 'freeze', value: { rows: 1, columns: 1 } } },
    {
      sheetId,
      operation: {
        case: 'dimension',
        value: { axis: WorkbookDimensionAxis.ROW, start: 8, pixels: 38 },
      },
    },
    {
      sheetId,
      operation: {
        case: 'dimension',
        value: { axis: WorkbookDimensionAxis.COLUMN, start: 4, end: 5, pixels: 165 },
      },
    },
    {
      sheetId,
      operation: { case: 'chart', value: { operation: { case: 'create', value: chart } } },
    },
  ];
  const batch = {
    workbookId,
    commandId: 'apply-ledger-commands',
    expectedRevision: workbook.revision,
    includePresentation: true,
    operation: { case: 'applyBatch' as const, value: { edits } },
  };
  const invalid = await sendWhiteboardRequest(server.address, owner, methods.updateWorkbook, {
    ...batch,
    operation: {
      case: 'applyBatch',
      value: {
        edits: [
          ...edits,
          {
            sheetId,
            operation: {
              case: 'writeRange',
              value: { address: 'B8', rows: [{ values: [text('未知类别')] }] },
            },
          },
        ],
      },
    },
  });
  expect(invalid.status).toBe(400);
  const unchanged = await callWhiteboard(server.address, owner, methods.getWorkbook, {
    workbookId,
    includePresentation: true,
  });
  expect(unchanged.workbook).toEqual(workbook);
  const saved = await callWhiteboard(server.address, owner, methods.updateWorkbook, batch);
  expect(saved.workbook?.revision).toBe(1n);
  const sheet = saved.workbook?.sheets[0];
  assert.ok(sheet);
  expect(sheet.columns.slice(0, range.columns.length)).toEqual(range.columns);
  expect(sheet.charts).toMatchObject([chart]);
  expect(JSON.parse(sheet.nativeJson!)).toMatchObject({
    frozen: { type: 'rangeBoth', range: { row_focus: 0, column_focus: 0 } },
    dataVerification: { '7_1': { type: 'dropdown', value1: '收入,支出', prohibitInput: true } },
    celldata: expect.arrayContaining([
      {
        r: 7,
        c: 3,
        v: {
          ct: { fa: '¥#,##0.00', t: 'n' },
          ff: 'Arial',
          fs: 14,
          bl: 1,
          it: 1,
          un: 0,
          fc: '#214365',
          bg: '#d2e3f0',
          ht: '2',
          vt: '2',
          tb: '2',
        },
      },
    ]),
    config: {
      rowlen: { '7': 38 },
      columnlen: { '3': 165, '4': 165 },
      borderInfo: [
        {
          borderType: 'border-all',
          color: '#b45f06',
          style: '4',
          range: [{ row: [7, 8], column: [3, 4] }],
        },
      ],
    },
  });
  const updated = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId,
  });
  expect(updated.rows.slice(0, range.rows.length)).toEqual(
    range.rows.map(({ rowId, values }) => ({
      $typeName: 'luming.studio.v1.WorkbookRow',
      rowId,
      values: [
        ...values,
        ...Array.from({ length: 2 }, () => expect.objectContaining({ value: { case: undefined } })),
      ],
    })),
  );
  expect(updated.rows[6]?.values[4]?.value.value).toBe(10900);
  expect(updated.rows[7]?.values[3]?.value.value).toBe(14000);
  const summaryRange = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId: summary.sheetId,
  });
  expect(summaryRange.rows[0]?.values[0]?.value.value).toBe(10900);
  await server.restart();
  expect(await callWhiteboard(server.address, owner, methods.updateWorkbook, batch)).toEqual(saved);

  const movedPosition = { row: 5, column: 8, offsetX: 22.5, offsetY: 12.25 };
  const next = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    ...batch,
    commandId: 'move-chart-and-adjust-validation',
    expectedRevision: 1n,
    operation: {
      case: 'applyBatch',
      value: {
        edits: [
          {
            sheetId,
            operation: {
              case: 'chart',
              value: {
                operation: { case: 'update', value: { id: chart.id, position: movedPosition } },
              },
            },
          },
          {
            sheetId,
            operation: {
              case: 'validation',
              value: { address: 'B8', operation: { case: 'clear', value: true } },
            },
          },
          {
            sheetId,
            operation: {
              case: 'validation',
              value: { address: 'B7', operation: { case: 'list', value: { values: ['A1'] } } },
            },
          },
          {
            sheetId,
            operation: {
              case: 'writeRange',
              value: {
                address: 'B7',
                rows: [{ values: [text('A1')] }, { values: [text('人工复核')] }],
              },
            },
          },
        ],
      },
    },
  });
  expect(next.workbook?.revision).toBe(2n);
  expect(next.workbook?.sheets[0]?.charts).toMatchObject([{ ...chart, position: movedPosition }]);
  const movedLayout: unknown = JSON.parse(next.workbook?.sheets[0]?.nativeJson ?? '{}');
  expect(movedLayout).toMatchObject({ dataVerification: { '6_1': { value1: 'A1,' } } });
  expect(movedLayout).not.toHaveProperty(['dataVerification', '7_1']);
  const afterMove = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
    workbookId,
    sheetId,
    rowOffset: 5,
    rowLimit: 2,
    columnOffset: 1,
    columnLimit: 1,
  });
  expect(afterMove.rows.map(({ values }) => values[0]?.value.value)).toEqual(['A1', '人工复核']);
  const removed = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    ...batch,
    commandId: 'remove-chart',
    expectedRevision: 2n,
    operation: {
      case: 'applyBatch',
      value: {
        edits: [
          {
            sheetId,
            operation: {
              case: 'chart',
              value: { operation: { case: 'deleteChartId', value: chart.id } },
            },
          },
        ],
      },
    },
  });
  expect(removed.workbook?.sheets[0]?.charts).toEqual([]);
  expect(removed.workbook!.sheets[0]!.nativeJson).toBe(next.workbook!.sheets[0]!.nativeJson);
});

test('retargets qualified formulas by sheet identity across rename and replacement', async () => {
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'create-sheet-reference-example',
    title: '项目收支明细',
    sheets: [
      {
        name: '收支明细',
        columnNames: ['摘要', '分类', '支出', '收入', '余额'],
        rows: [
          ...Array.from({ length: 7 }, () => ({ values: [] })),
          { values: [text('合计'), number(0), number(3100), number(14000), number(10900)] },
        ],
      },
      {
        name: '月度汇总',
        columnNames: [
          '净收入',
          '文字说明',
          '直接引用',
          '公式文本',
          '包含引号',
          '中文直接引用',
          '点号表名',
        ],
        rows: [
          {
            values: [
              { formula: "='收支明细'!E9" },
              text("='收支明细'!E9"),
              { formula: '=budget!$A$2' },
              { formula: '="Budget!A2"' },
              { formula: '="Budget!A2: ""原文"""' },
              { formula: '=收支明细!$E$9' },
              { formula: '=华东.组!A2' },
            ],
          },
        ],
      },
      { name: 'Budget', columnNames: ['说明'], rows: [{ values: [number(300)] }] },
      { name: '华东.组', columnNames: ['说明'], rows: [{ values: [number(600)] }] },
    ],
  });
  assert.ok(workbook);
  const [ledger, summary, budget, region] = workbook.sheets;
  assert.ok(ledger && summary && budget && region);
  const { workbookId } = workbook;
  const read = (sheetId: string, revision?: bigint) =>
    callWhiteboard(server.address, owner, methods.readWorkbookRange, {
      workbookId,
      sheetId,
      revision,
    });
  const original = await read(summary.sheetId);
  expect(original.rows[0]?.values[0]?.value.value).toBe(10900);
  const renamed = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    workbookId,
    commandId: 'rename-source-direct',
    expectedRevision: 0n,
    operation: {
      case: 'renameSheet',
      value: { sheetId: ledger.sheetId, name: '本月明细' },
    },
  });
  expect(renamed.workbook?.revision).toBe(1n);
  const afterRename = await read(summary.sheetId);
  expect(afterRename.rows[0]?.values[0]).toMatchObject({
    formula: "='本月明细'!E9",
    ...number(10900),
  });
  expect(afterRename.rows[0]?.values[1]).toMatchObject(text("='收支明细'!E9"));
  expect(afterRename.rows[0]?.values[5]).toMatchObject({
    formula: "='本月明细'!$E$9",
    ...number(10900),
  });
  const snapshots = await Promise.all(
    [ledger, summary, budget, region].map(async ({ sheetId, name, columns }) => ({
      sheetId,
      name,
      columns,
      rows: (await read(sheetId)).rows,
    })),
  );
  const [ledgerSnapshot, summarySnapshot, budgetSnapshot, regionSnapshot] = snapshots;
  assert.ok(ledgerSnapshot && summarySnapshot && budgetSnapshot && regionSnapshot);
  const replacement = {
    workbookId,
    commandId: 'rename-by-snapshot',
    expectedRevision: 1n,
    operation: {
      case: 'replaceSheets' as const,
      value: {
        sheets: [
          { ...ledgerSnapshot, name: '三月明细' },
          summarySnapshot,
          { ...budgetSnapshot, name: "Owner's Budget" },
          { ...regionSnapshot, name: '华西.组' },
        ],
      },
    },
  };
  const applied = await callWhiteboard(server.address, owner, methods.updateWorkbook, replacement);
  await server.restart();
  const afterReplacement = await read(summary.sheetId);
  expect(afterReplacement.revision).toBe(2n);
  const [restoredRow] = afterReplacement.rows;
  assert.ok(restoredRow);
  expect(restoredRow.values[0]).toMatchObject({
    formula: "='三月明细'!E9",
    ...number(10900),
  });
  expect(restoredRow.values[1]).toMatchObject(text("='收支明细'!E9"));
  expect(restoredRow.values[2]).toMatchObject({
    formula: "='Owner''s Budget'!$A$2",
    ...number(300),
  });
  expect(restoredRow.values[3]).toMatchObject(text('Budget!A2'));
  expect(restoredRow.values[4]).toEqual(original.rows[0]?.values[4]);
  expect(restoredRow.values[5]).toMatchObject({
    formula: "='三月明细'!$E$9",
    ...number(10900),
  });
  expect(restoredRow.values[6]).toMatchObject({
    formula: "='华西.组'!A2",
    ...number(600),
  });
  expect(await read(summary.sheetId, 1n)).toEqual(afterRename);
  expect(await read(summary.sheetId, 0n)).toEqual(original);
  expect(await callWhiteboard(server.address, owner, methods.updateWorkbook, replacement)).toEqual(
    applied,
  );
});
