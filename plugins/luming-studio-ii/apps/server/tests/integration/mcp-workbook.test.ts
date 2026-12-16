import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer } from '../../src/entrypoints/mcp/index.js';
import { actorHeader, callWhiteboard } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const http = useWhiteboardTestServer();
const owner = 'mcp-workbook-owner';

type ServerOptions = Parameters<typeof createStudioMcpServer>[0];
type ExportWriter = NonNullable<ServerOptions['writeExportFile']>;
type AfterRequest = (route: string) => Promise<void>;

async function connect(actor = owner, writeExportFile?: ExportWriter, afterRequest?: AfterRequest) {
  const server = createStudioMcpServer({
    html: '<html></html>',
    ...(writeExportFile && { writeExportFile }),
    pluginVersion: '1.0.0',
    now: () => 0,
    allocateId: () => '11111111-1111-4111-8111-111111111111',
    createFile: () => Promise.reject(new Error('Unexpected file spool.')),
    async dispatch(request, signal) {
      const reply = await fetch(new URL(request.route, http.address), {
        method: request.method,
        headers: { [actorHeader]: actor, 'content-type': request.mediaType ?? '' },
        body: request.body instanceof Uint8Array ? Buffer.from(request.body) : request.body,
        signal,
      });
      await afterRequest?.(request.route);
      return reply;
    },
    onError() {},
  });
  const client = new Client({ name: 'mcp-workbook-acceptance', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    listTools: () => client.listTools(),
    call: (name: string, args: Record<string, unknown>) =>
      client.callTool({ name, arguments: args }),
    async close() {
      await client.close();
      await server.close();
    },
  };
}

type Studio = Awaited<ReturnType<typeof connect>>;
type Result = Awaited<ReturnType<Studio['call']>>;
type CellValue = string | boolean | number | null;
interface SheetColumn {
  columnId: string;
  name: string;
}
interface WorkbookHead {
  readonly workbookId: string;
  readonly revision: string;
  readonly sheets: readonly {
    readonly sheetId: string;
    readonly name: string;
    readonly columns: readonly SheetColumn[];
  }[];
}
interface FormulaReference {
  readonly columnId: string;
  readonly formula: string;
}
interface RangeRow {
  readonly rowId: string;
  readonly values: readonly CellValue[];
  readonly formulas?: readonly FormulaReference[];
}
interface Range {
  readonly nextRowOffset?: number;
  readonly rows: readonly RangeRow[];
}
interface TaggedProjectArtifact {
  projectId: string;
  tags: readonly { tagId: string }[];
}

function data<T>(result: Result): T {
  expect(result.isError).not.toBe(true);
  const view = result.structuredContent as { ok?: boolean; data?: T } | undefined;
  if (view?.ok !== true || view.data === undefined) {
    throw new Error('Expected workbook data. ' + JSON.stringify(view));
  }

  return view.data;
}

async function fixture(studio: Studio) {
  const created = {
    action: 'create',
    commandId: 'mcp-workbook-create',
    title: '联调手册',
    folderId: 'mcp-workbook-folder',
    sheets: [
      {
        name: '用例字段',
        columnNames: ['字段号', '说明', '填写方', '启用'],
        rows: [
          { values: ['03', '保留', null, false] },
          { values: ['07', '待确定', '设备端', true] },
          { values: ['12', '本机校验', '主站', 7] },
        ],
      },
      { name: '指令字段', columnNames: ['指令码'], rows: [{ values: ['0012'] }] },
    ],
  };
  const folder = await studio.call('folder_manage', {
    action: 'create',
    name: '通讯协议',
    folderId: created.folderId,
  });
  data(folder);

  const reply = await studio.call('workbook_manage', created);
  const { workbook } = data<{ workbook: WorkbookHead }>(reply);
  expect(workbook.sheets.map(({ name }) => name)).toEqual(['用例字段', '指令字段']);
  expect(data(await studio.call('workbook_manage', created))).toEqual(data(reply));

  return { workbook, folderId: created.folderId };
}

interface WorkbookContextSheet {
  readonly sheetId: string;
  readonly address?: string;
  readonly csv?: string;
  readonly empty?: boolean;
  readonly truncated?: boolean;
}

interface WorkbookContext {
  readonly revision: string;
  readonly sheets: readonly WorkbookContextSheet[];
  readonly truncated?: boolean;
}

async function readWorkbookContext(studio: Studio, input: Record<string, unknown>) {
  const reply = await studio.call('artifact_context', input);
  expect(reply.content).toEqual([]);
  return data<WorkbookContext>(reply);
}

function csvLines(sheet: WorkbookContextSheet | undefined) {
  return sheet?.csv?.replace(/\r\n/gu, '\n').replace(/\n$/u, '');
}

async function contextFixture(studio: Studio) {
  const { workbook } = data<{ workbook: WorkbookHead }>(
    await studio.call('workbook_manage', {
      action: 'create',
      commandId: 'workbook-agent-context-setup',
      title: '项目收支明细',
      sheets: [
        {
          name: '明细',
          columnNames: ['事项', '款项', '已核', '余额'],
          rows: [
            { values: ['验收尾款', 2000, false, { formula: '=B2+8400' }] },
            { values: ['交通', 0, true, null] },
          ],
        },
        {
          name: '联调说明',
          columnNames: ['字段号', '说明'],
          rows: [{ values: ['07,12', '应答说"已收到"\n再核对状态'] }],
        },
      ],
    }),
  );

  return workbook;
}

test('provides the saved workbook facts for a task in compact CSV', async () => {
  const studio = await connect();
  try {
    const { workbookId, revision, sheets } = await contextFixture(studio);
    const [ledger, notes] = sheets;
    assert.ok(ledger && notes);
    const result = await readWorkbookContext(studio, { workbookId });
    expect(result).toMatchObject({
      kind: 'workbook',
      workbookId,
      title: '项目收支明细',
      revision,
      sheets: [
        { sheetId: ledger.sheetId, name: ledger.name, address: 'A1:D3' },
        { sheetId: notes.sheetId, name: notes.name, address: 'A1:B2' },
      ],
    });
    expect(result.truncated).toBeFalsy();
    expect(csvLines(result.sheets[0])).toBe(
      '事项,款项,已核,余额\n验收尾款,2000,false,10400\n交通,0,true,',
    );
    expect(csvLines(result.sheets[1])).toBe('字段号,说明\n"07,12","应答说""已收到""\n再核对状态"');
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('=B2+8400');
    expect(serialized).not.toContain('rowId');
    expect(serialized).not.toContain('columnId');
    expect(serialized).not.toContain('presentation');

    const empty = await readWorkbookContext(studio, {
      workbookId,
      sheetId: notes.sheetId,
      address: 'A3:B3',
    });
    expect(empty.sheets).toMatchObject([{ sheetId: notes.sheetId, empty: true }]);
    expect(empty.sheets[0]?.address).toBeUndefined();
    expect(empty.sheets[0]?.csv).toBeUndefined();
    expect(empty.truncated).toBeFalsy();
  } finally {
    await studio.close();
  }
});

test('keeps an A1 selection at one saved revision when another request edits the workbook', async () => {
  const studio = await connect();
  try {
    const { workbookId, revision, sheets } = await contextFixture(studio);
    const sheetId = sheets[0]?.sheetId;
    assert.ok(sheetId);
    const selection = { workbookId, sheetId, address: 'B2:D3' };
    let updatedRevision: string | undefined;
    const reader = await connect(owner, undefined, async (route) => {
      if (route.endsWith('/GetWorkbook') && updatedRevision === undefined) {
        const { workbook: updated } = data<{ workbook: WorkbookHead }>(
          await studio.call('workbook_manage', {
            action: 'apply_batch',
            workbookId,
            expectedRevision: revision,
            commandId: 'workbook-agent-context-update',
            edits: [{ kind: 'write_range', sheetId, address: 'B2', rows: [{ values: [2500] }] }],
          }),
        );
        updatedRevision = updated.revision;
      }
    });

    try {
      const inProgress = await readWorkbookContext(reader, selection);
      assert.ok(updatedRevision);
      const [old, head] = await Promise.all([
        readWorkbookContext(studio, { ...selection, revision }),
        readWorkbookContext(studio, selection),
      ]);
      expect(inProgress).toEqual(old);
      expect(old.revision).toBe(revision);
      expect(head.revision).toBe(updatedRevision);
      expect(old.sheets).toMatchObject([{ sheetId, address: selection.address }]);
      expect(head.sheets).toMatchObject([{ sheetId, address: selection.address }]);
      expect(csvLines(old.sheets[0])).toBe('2000,false,10400\n0,true,');
      expect(csvLines(head.sheets[0])).toBe('2500,false,10900\n0,true,');
    } finally {
      await reader.close();
    }
  } finally {
    await studio.close();
  }
});

test('marks the context budget boundary and keeps omitted rows available for exact reads', async () => {
  const studio = await connect();
  try {
    const note = '预算'.repeat(900);
    const oversized = '补充记录'.repeat(1_000);
    const { workbook } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'create',
        commandId: 'workbook-agent-context-budget',
        title: '详细记录',
        sheets: [
          {
            name: '记录',
            columnNames: ['事项', '内容'],
            rows: [
              { values: ['初稿', note] },
              { values: ['复核', note] },
              { values: ['附录', oversized] },
            ],
          },
        ],
      }),
    );
    const { workbookId, sheets } = workbook;
    const sheetId = sheets[0]?.sheetId;
    assert.ok(sheetId);
    const result = await readWorkbookContext(studio, { workbookId, sheetId, address: 'A1:B3' });
    expect(result).toMatchObject({
      revision: workbook.revision,
      truncated: true,
      read: expect.stringContaining('workbook_read'),
      sheets: [{ sheetId, address: 'A1:B2', truncated: true }],
    });
    expect(csvLines(result.sheets[0])).toBe('事项,内容\n初稿,' + note);
    expect(Buffer.byteLength(JSON.stringify(result), 'utf8')).toBeLessThan(8 * 1024);
    const remaining = data(
      await studio.call('workbook_read', {
        action: 'range',
        workbookId,
        sheetId,
        revision: result.revision,
        address: 'A3:B3',
      }),
    );
    expect(remaining).toMatchObject({ rows: [{ values: ['复核', note] }] });

    const tooLong = await readWorkbookContext(studio, { workbookId, sheetId, address: 'B4' });
    expect(tooLong).toMatchObject({ truncated: true, sheets: [{ sheetId, truncated: true }] });
    expect(tooLong.sheets[0]?.address).toBeUndefined();
    expect(tooLong.sheets[0]?.csv).toBeUndefined();
    expect(tooLong.sheets[0]?.empty).toBeUndefined();
  } finally {
    await studio.close();
  }
});

test('validates workbook context selections and protects workbook contents from other actors', async () => {
  const studio = await connect();
  const other = await connect('other-workbook-context-reader');
  try {
    const { workbookId, sheets } = await contextFixture(studio);
    const sheetId = sheets[0]?.sheetId;
    assert.ok(sheetId);
    const denied = await other.call('artifact_context', { workbookId, sheetId, address: 'A2:D2' });
    expect(denied.isError).toBe(true);
    expect(denied.structuredContent).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(JSON.stringify(denied)).not.toContain('验收尾款');

    for (const selection of [
      { address: 'A2:D2' },
      { sheetId, address: 'A0:D2' },
      { sheetId, scope: { kind: 'board' } },
      { sheetId, boardId: 'another-source' },
    ]) {
      const result = await studio.call('artifact_context', { workbookId, ...selection });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).not.toContain('验收尾款');
    }
  } finally {
    await studio.close();
    await other.close();
  }
});

test('discovers workbooks in the directory and reads bounded typed values at a saved revision', async () => {
  const studio = await connect();
  try {
    const { tools } = await studio.listTools();
    expect(tools.find(({ name }) => name === 'workbook_read')?.annotations?.readOnlyHint).toBe(
      true,
    );
    const { workbook, folderId } = await fixture(studio);
    const { workbookId, revision, sheets } = workbook;
    const listed = data(await studio.call('artifact_list', { kinds: ['workbook'] }));
    expect(listed).toMatchObject({
      artifacts: [{ id: workbookId, type: 'workbook', folderId, title: '联调手册' }],
    });
    expect(
      data(await studio.call('folder_list', { folderId, includeWorkbooks: true })),
    ).toMatchObject({
      items: [{ type: 'workbook', id: workbookId, name: '联调手册' }],
    });
    expect(data(await studio.call('folder_list', { folderId }))).toMatchObject({ items: [] });
    expect(data(await studio.call('workbook_read', { action: 'info', workbookId }))).toEqual({
      workbook,
    });

    const sheetId = sheets[0]?.sheetId;
    const range = { action: 'range', workbookId, sheetId, revision };
    const result = data<Range>(
      await studio.call('workbook_read', {
        ...range,
        rowOffset: 1,
        rowLimit: 1,
        columnOffset: 1,
        columnLimit: 2,
      }),
    );
    expect(result).toMatchObject({
      nextRowOffset: 2,
      totalRows: 3,
      columns: [{ name: '说明' }, { name: '填写方' }],
      rows: [{ rowId: expect.any(String), values: ['待确定', '设备端'] }],
    });
    expect(data(await studio.call('workbook_read', range))).toMatchObject({
      rows: [
        { values: ['03', '保留', null, false] },
        { values: ['07', '待确定', '设备端', true] },
        { values: ['12', '本机校验', '主站', 7] },
      ],
    });
  } finally {
    await studio.close();
  }
});

test('writes only the specified cell and preserves its original revision across restart', async () => {
  const studio = await connect();
  try {
    const { workbook } = await fixture(studio);
    const { workbookId, revision, sheets } = workbook;
    const sheetId = sheets[0]?.sheetId;
    const columnId = sheets[0]?.columns[1]?.columnId;
    const query = {
      action: 'range',
      workbookId,
      sheetId,
      rowOffset: 1,
      rowLimit: 2,
      columnLimit: 2,
    };
    const before = data<Range>(await studio.call('workbook_read', { ...query, revision }));
    const rowId = before.rows[0]?.rowId;
    const changed = { rowId, columnId, value: '响应状态' };
    const edit = {
      action: 'set_cells',
      commandId: 'mcp-workbook-edit',
      workbookId,
      sheetId,
      expectedRevision: revision,
      cells: [changed],
    };
    const saved = await studio.call('workbook_manage', edit);
    const { workbook: head } = data<{ workbook: WorkbookHead }>(saved);
    expect(head.revision).not.toBe(revision);
    expect(data(await studio.call('workbook_manage', edit))).toEqual(data(saved));

    const stale = await studio.call('workbook_manage', {
      ...edit,
      commandId: 'stale-workbook-edit',
    });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    const invalid = await studio.call('workbook_manage', {
      ...edit,
      commandId: 'invalid-workbook-edit',
      expectedRevision: head.revision,
      cells: [
        { ...changed, value: null },
        { ...changed, rowId: 'missing-row' },
      ],
    });
    expect(invalid.isError).toBe(true);

    await http.restart();
    expect(data(await studio.call('workbook_read', query))).toMatchObject({
      revision: head.revision,
      rows: [{ rowId, values: ['07', '响应状态'] }, { values: ['12', '本机校验'] }],
    });
    expect(data(await studio.call('workbook_read', { ...query, revision }))).toEqual(before);
    expect(
      data(
        await studio.call('workbook_read', {
          ...query,
          sheetId: sheets[1]?.sheetId,
          rowOffset: 0,
        }),
      ),
    ).toMatchObject({ rows: [{ values: ['0012'] }] });
  } finally {
    await studio.close();
  }
});

async function ledgerFixture(studio: Studio) {
  const { workbook } = data<{ workbook: WorkbookHead }>(
    await studio.call('workbook_manage', {
      action: 'create',
      commandId: 'mcp-ledger-create',
      title: '项目收支明细',
      sheets: [
        {
          name: '收支明细',
          columnNames: ['摘要', '类别', '支出金额', '收入金额', '余额'],
          rows: [
            { values: ['项目预付款', '收入', null, 8000, { formula: '=D2-C2' }] },
            { values: ['设备租赁', '支出', 1200, null, { formula: '=E2+D3-C3' }] },
            { values: ['现场交通', '支出', 320, null, { formula: '=E3+D4-C4' }] },
            { values: ['阶段回款', '收入', null, 3500, { formula: '=E4+D5-C5' }] },
            { values: ['联调材料', '支出', 680, null, { formula: '=E5+D6-C6' }] },
            { values: ['场地费用', '支出', 900, null, { formula: '=E6+D7-C7' }] },
            { values: ['验收尾款', '收入', null, 2000, { formula: '=E7+D8-C8' }] },
            {
              values: [
                '合计',
                '=E7+D8-C8',
                { formula: '=SUM(C2:C8)' },
                { formula: '=SUM(D2:D8)' },
                { formula: '=D9-C9' },
              ],
            },
          ],
        },
        {
          name: '月度汇总',
          columnNames: ['净余额'],
          rows: [{ values: [{ formula: "='收支明细'!E9" }] }],
        },
      ],
    }),
  );

  return workbook;
}

interface WorkbookTaskNote {
  readonly workbookId: string;
  readonly noteId: string;
  readonly sheetId: string;
  readonly revision: string;
  readonly ranges: readonly string[];
  readonly text: string;
}

test('uses an attached workbook note to read selections before an explicitly requested ledger edit', async () => {
  const studio = await connect();
  const stranger = await connect('mcp-workbook-stranger');
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const sheet = sheets[0];
    assert.ok(sheet);
    const { sheetId } = sheet;
    const request = '把验收尾款改成 2,500 元，并核对期末余额。';
    const { note: saved } = await callWhiteboard(
      http.address,
      owner,
      WorkbookService.method.createWorkbookNote,
      {
        workbookId,
        sheetId,
        revision: BigInt(revision),
        text: request,
        commandId: 'mcp-ledger-note',
        ranges: [
          { startRow: 7, endRow: 7, startColumn: 3, endColumn: 3 },
          { startRow: 8, endRow: 8, startColumn: 4, endColumn: 4 },
        ],
      },
    );
    assert.ok(saved);
    const input = { action: 'note', workbookId, noteId: saved.noteId };
    const reply = await studio.call('workbook_read', input);
    expect(reply.content).toEqual([]);
    const { note } = data<{ note: WorkbookTaskNote }>(reply);
    expect(note).toEqual({
      workbookId,
      noteId: saved.noteId,
      sheetId,
      revision,
      ranges: ['D8', 'E9'],
      text: request,
    });
    expect((await stranger.call('workbook_read', input)).isError).toBe(true);
    expect((await studio.call('workbook_read', { action: 'note', workbookId })).isError).toBe(true);
    expect((await studio.call('workbook_read', { ...input, noteId: 'missing-note' })).isError).toBe(
      true,
    );

    const targets = { workbookId: note.workbookId, sheetId: note.sheetId };
    const readSelections = (version?: string) =>
      Promise.all(
        note.ranges.map(async (address) => {
          const result = await readWorkbookContext(studio, {
            ...targets,
            address,
            revision: version,
          });
          expect(result.sheets[0]?.address).toBe(address);
          return { revision: result.revision, value: csvLines(result.sheets[0]) };
        }),
      );
    expect(await readSelections(note.revision)).toEqual([
      { revision, value: '2000' },
      { revision, value: '10400' },
    ]);
    expect(await readSelections()).toEqual(await readSelections(note.revision));

    const footer = { action: 'range', ...targets, address: 'D8:E9' };
    const old = data<Range>(await studio.call('workbook_read', { ...footer, revision }));
    const row = old.rows[0];
    const column = sheet.columns[3];
    assert.ok(row && column);
    const concurrent = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'rename_sheet',
        ...targets,
        expectedRevision: revision,
        commandId: 'mcp-ledger-note-concurrent-rename',
        name: '收支明细（复核）',
      }),
    ).workbook;
    const edit = {
      action: 'set_cells',
      ...targets,
      commandId: 'mcp-ledger-note-apply',
      cells: [{ rowId: row.rowId, columnId: column.columnId, value: 2500 }],
    };
    const stale = await studio.call('workbook_manage', { ...edit, expectedRevision: revision });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    expect(await readSelections()).toEqual([
      { revision: concurrent.revision, value: '2000' },
      { revision: concurrent.revision, value: '10400' },
    ]);
    expect(data(await studio.call('workbook_read', footer))).toMatchObject({ rows: old.rows });

    const result = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', { ...edit, expectedRevision: concurrent.revision }),
    );
    expect(await readSelections(result.workbook.revision)).toEqual([
      { revision: result.workbook.revision, value: '2500' },
      { revision: result.workbook.revision, value: '10900' },
    ]);
    expect(data(await studio.call('workbook_read', input))).toEqual({ note });
    expect(data(await studio.call('workbook_read', { ...footer, revision }))).toMatchObject({
      rows: old.rows,
    });
  } finally {
    await stranger.close();
    await studio.close();
  }
});

test('recalculates explicit ledger formulas on MCP edits and keeps legacy formula-looking text', async () => {
  const studio = await connect();
  try {
    const workbook = await ledgerFixture(studio);
    const { workbookId, revision } = workbook;
    const sheet = workbook.sheets[0];
    const summary = workbook.sheets[1];
    assert.ok(sheet && summary);
    const { sheetId, columns } = sheet;
    const incomeColumn = columns[3];
    const balanceColumn = columns[4];
    assert.ok(incomeColumn && balanceColumn);
    const range = { action: 'range', workbookId, sheetId, rowOffset: 6, rowLimit: 2 };
    const before = data<Range>(await studio.call('workbook_read', { ...range, revision }));
    const last = before.rows[0];
    assert.ok(last);
    expect(last).toMatchObject({
      values: ['验收尾款', '收入', null, 2000, 10400],
      formulas: [{ columnId: balanceColumn.columnId, formula: '=E7+D8-C8' }],
    });
    expect(before.rows[1]?.values).toEqual(['合计', '=E7+D8-C8', 3100, 13500, 10400]);

    const saved = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'set_cells',
        commandId: 'mcp-ledger-income-edit',
        workbookId,
        expectedRevision: revision,
        sheetId,
        cells: [{ rowId: last.rowId, columnId: incomeColumn.columnId, value: 2500 }],
      }),
    ).workbook;
    await http.restart();
    const after = data<Range>(
      await studio.call('workbook_read', { ...range, revision: saved.revision }),
    );
    expect(after.rows[0]).toEqual({ ...last, values: ['验收尾款', '收入', null, 2500, 10900] });
    expect(after.rows[1]?.values).toEqual(['合计', '=E7+D8-C8', 3100, 14000, 10900]);
    expect(
      data<Range>(
        await studio.call('workbook_read', {
          action: 'range',
          workbookId,
          sheetId: summary.sheetId,
          revision: saved.revision,
        }),
      ).rows[0]?.values,
    ).toEqual([10900]);
    const sliced = data<Range>(
      await studio.call('workbook_read', { ...range, columnOffset: 4, columnLimit: 1 }),
    );
    expect(sliced.rows[0]).toEqual({
      rowId: last.rowId,
      values: [10900],
      formulas: [{ columnId: balanceColumn.columnId, formula: '=E7+D8-C8' }],
    });
    expect(data(await studio.call('workbook_read', { ...range, revision }))).toEqual(before);

    const expenseColumn = columns[2];
    assert.ok(expenseColumn);
    const formulaEdit = {
      action: 'set_cells',
      commandId: 'mcp-ledger-expense-formula',
      workbookId,
      expectedRevision: saved.revision,
      sheetId,
      cells: [{ rowId: last.rowId, columnId: expenseColumn.columnId, value: { formula: '=5+5' } }],
    };
    const { workbook: calculated } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', formulaEdit),
    );
    const result = data<Range>(
      await studio.call('workbook_read', { ...range, revision: calculated.revision }),
    );
    expect(result.rows[0]).toEqual({
      rowId: last.rowId,
      values: ['验收尾款', '收入', 10, 2500, 10890],
      formulas: [
        { columnId: expenseColumn.columnId, formula: '=5+5' },
        { columnId: balanceColumn.columnId, formula: '=E7+D8-C8' },
      ],
    });
    expect(result.rows[1]?.values).toEqual(['合计', '=E7+D8-C8', 3110, 14000, 10890]);
  } finally {
    await studio.close();
  }
});

test('discovers separate inputs for structure, cell values and typed batch edits', async () => {
  const studio = await connect();
  try {
    const { tools } = await studio.listTools();
    const schema = (tool: string) => tools.find(({ name }) => name === tool)?.inputSchema;
    const structure = schema('workbook_manage');
    expect(structure?.properties?.action).toMatchObject({
      enum: [
        'create',
        'add_sheet',
        'append_rows',
        'append_columns',
        'rename_column',
        'rename_sheet',
      ],
    });
    expect(structure?.properties).not.toHaveProperty('cells');
    expect(structure?.properties).not.toHaveProperty('edits');
    const write = schema('workbook_write');
    expect(write?.required).toEqual(
      expect.arrayContaining(['commandId', 'workbookId', 'sheetId', 'expectedRevision']),
    );
    expect(write?.properties).toMatchObject({
      address: { type: 'string' },
      values: { type: 'array', items: { type: 'array' } },
      cells: { type: 'array', items: { type: 'object' } },
    });
    expect(JSON.stringify(write)).toContain('formula');
    expect(JSON.stringify(write)).not.toContain('chart');
    const batch = schema('workbook_batch');
    expect(batch?.properties).not.toHaveProperty('action');
    expect(batch?.properties?.edits).toMatchObject({ type: 'array' });
    for (const field of [
      'write_range',
      'format_range',
      'set_validation',
      'clear_validation',
      'resize',
      'freeze',
      'create_chart',
      'update_chart',
      'delete_chart',
      'decimalPlaces',
      'chartId',
      'position',
    ]) {
      expect(JSON.stringify(batch?.properties?.edits)).toContain(field);
    }
    const readSchema = schema('workbook_read');
    expect(readSchema?.properties).toHaveProperty('address');
    expect(readSchema?.properties).toHaveProperty('includePresentation');
  } finally {
    await studio.close();
  }
});

test('writes a rectangle or stable IDs and preserves formula, version and replay semantics', async () => {
  const studio = await connect();
  const stranger = await connect('workbook-write-outsider');
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const [ledger, summary] = sheets;
    assert.ok(ledger && summary);
    const { sheetId } = ledger;
    const target = { workbookId, sheetId };
    const write = {
      ...target,
      expectedRevision: revision,
      commandId: 'income-d8',
      address: 'D8',
      values: [[2500]],
    };
    expect((await stranger.call('workbook_write', write)).isError).toBe(true);
    const receipt = data<{ revision: string }>(await studio.call('workbook_write', write));
    expect(receipt).toEqual({ ...target, revision: expect.any(String), address: 'D8' });
    expect(receipt.revision).not.toBe(revision);
    expect(data(await studio.call('workbook_write', write))).toEqual(receipt);
    const stale = await studio.call('workbook_write', { ...write, commandId: 'stale-d8' });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    const read = { action: 'range', ...target, address: 'D8:E8' };
    const updated = data<Range>(
      await studio.call('workbook_read', { ...read, revision: receipt.revision }),
    );
    expect(updated.rows[0]?.values).toEqual([2500, 10900]);
    expect(
      data(
        await studio.call('workbook_read', {
          ...read,
          sheetId: summary.sheetId,
          address: 'A2',
          revision: receipt.revision,
        }),
      ),
    ).toMatchObject({ rows: [{ values: [10900] }] });
    const stable = {
      ...target,
      commandId: 'income-id',
      expectedRevision: receipt.revision,
      cells: [
        { rowId: updated.rows[0]?.rowId, columnId: ledger.columns[3]?.columnId, value: 2200 },
      ],
    };
    const second = data<{ revision: string }>(await studio.call('workbook_write', stable));
    expect(second).toEqual({ ...target, revision: expect.any(String) });
    const legacy = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', { action: 'set_cells', ...stable }),
    );
    expect(legacy.workbook).toMatchObject({ workbookId, revision: second.revision, sheets });
    expect(
      data(await studio.call('workbook_read', { ...read, revision: second.revision })),
    ).toMatchObject({ rows: [{ values: [2200, 10600] }] });
    const rectangle = data<{ revision: string }>(
      await studio.call('workbook_write', {
        ...target,
        commandId: 'rectangle',
        expectedRevision: second.revision,
        address: 'F2',
        values: [
          ['=D8+1', { formula: '=D8+1' }],
          [true, null],
        ],
      }),
    );
    expect(rectangle).toEqual({ ...target, revision: expect.any(String), address: 'F2:G3' });
    expect(
      data(await studio.call('workbook_read', { action: 'range', ...rectangle })),
    ).toMatchObject({
      rows: [
        { values: ['=D8+1', 2201], formulas: [{ formula: '=D8+1' }] },
        { values: [true, null] },
      ],
    });
  } finally {
    await stranger.close();
    await studio.close();
  }
});

test('rejects mixed, missing or malformed write inputs without changing the saved version', async () => {
  const studio = await connect();
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const ledger = sheets[0];
    assert.ok(ledger);
    const target = { workbookId, sheetId: ledger.sheetId };
    const read = { action: 'range', ...target, address: 'D8' };
    const original = data<Range>(await studio.call('workbook_read', read));
    const cells = [
      { rowId: original.rows[0]?.rowId, columnId: ledger.columns[3]?.columnId, value: 1234 },
    ];
    const range = { address: 'D8', values: [[2500]] };
    const invalid = [
      {},
      { address: 'D8' },
      { values: [[1]] },
      { cells: [] },
      { cells, ...range },
      { cells, address: 'D8' },
      { cells, values: [[1]] },
      { ...range, action: 'set_cells' },
      { ...range, values: [] },
      { ...range, values: [[]] },
      { ...range, values: [1] },
      { ...range, values: [[{ formula: 'D2+1' }]] },
    ];

    for (const [index, payload] of invalid.entries()) {
      const result = await studio.call('workbook_write', {
        ...target,
        expectedRevision: revision,
        commandId: 'invalid-' + index,
        ...payload,
      });
      expect(result.isError, JSON.stringify(payload)).toBe(true);
    }
    for (const [payload, hint] of [
      [{ ...range, values: [[1, 2], [3]] }, '矩形'],
      [{ ...range, address: 'D8:E9' }, '行列数'],
      [{ ...range, address: 'D1' }, '表头'],
    ] as const) {
      const result = await studio.call('workbook_write', {
        ...target,
        expectedRevision: revision,
        commandId: 'invalid-shape',
        ...payload,
      });
      expect(result.structuredContent).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT', message: expect.stringContaining(hint) },
      });
    }
    expect(data(await studio.call('workbook_read', read))).toEqual(original);
  } finally {
    await studio.close();
  }
});

test('applies discoverable model workbook batches, reads A1 layout and rejects conflicted writes', async () => {
  const studio = await connect();
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const ledger = sheets[0];
    const summary = sheets[1];
    assert.ok(ledger && summary);
    const { sheetId } = ledger;
    const chartId = 'ledger-income-chart';
    const request = {
      action: 'apply_batch',
      commandId: 'ledger-presentation',
      workbookId,
      expectedRevision: revision,
      edits: [
        {
          kind: 'format_range',
          sheetId,
          address: 'C2:E9',
          style: {
            numberFormat: { kind: 'currency', currencySymbol: '¥', decimalPlaces: 2 },
            horizontalAlign: 'right',
            border: { preset: 'outside', color: '#1f4d43', lineStyle: 'thin' },
          },
        },
        {
          kind: 'set_validation',
          sheetId,
          address: 'B2:B8',
          values: ['收入', '支出'],
          rejectInvalid: true,
        },
        { kind: 'freeze', sheetId, rows: 1, columns: 0 },
        { kind: 'resize', sheetId, axis: 'column', start: 1, pixels: 190 },
        {
          kind: 'create_chart',
          sheetId,
          chartId,
          type: 'line',
          title: '收支与余额',
          source: 'A1:E8',
          position: 'F2',
        },
        { kind: 'update_chart', sheetId, chartId, position: 'H5' },
      ],
    };
    const batch = {
      commandId: request.commandId,
      workbookId,
      expectedRevision: revision,
      edits: request.edits,
    };
    const receipt = data(await studio.call('workbook_batch', batch));
    expect(data(await studio.call('workbook_batch', batch))).toEqual(receipt);
    const committed = await studio.call('workbook_manage', request);
    const { workbook: edited } = data<{ workbook: WorkbookHead }>(committed);
    expect(receipt).toEqual({ workbookId, revision: edited.revision });
    expect(edited.revision).not.toBe(revision);
    expect(data(await studio.call('workbook_manage', request))).toEqual(data(committed));
    const stale = await studio.call('workbook_manage', {
      ...request,
      commandId: 'ledger-presentation-stale',
    });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });

    const read = {
      action: 'range',
      workbookId,
      sheetId,
      address: 'A1:E9',
      includePresentation: true,
    };
    const rendered = data(
      await studio.call('workbook_read', { ...read, revision: edited.revision }),
    );
    expect(rendered).toMatchObject({
      revision: edited.revision,
      header: { rowNumber: 1, values: ['摘要', '类别', '支出金额', '收入金额', '余额'] },
      presentation: {
        styles: expect.arrayContaining([
          expect.objectContaining({
            address: 'D8',
            numberFormat: expect.stringMatching(/¥.*#,##0\.00/u),
            horizontalAlign: 'right',
          }),
        ]),
        validations: expect.arrayContaining([
          { address: 'B8', type: 'dropdown', choices: ['收入', '支出'], rejectInvalid: true },
        ]),
        frozen: { rows: 1, columns: 0 },
        columnWidths: expect.arrayContaining([{ index: 1, pixels: 190 }]),
        borders: expect.arrayContaining([
          expect.objectContaining({ addresses: ['C2:E9'], preset: 'outside', lineStyle: 'thin' }),
        ]),
        charts: [{ chartId, type: 'line', source: 'A1:E8', position: 'H5' }],
      },
    });
    expect(JSON.stringify(rendered)).not.toContain('nativeJson');

    const incomeEdit = {
      ...request,
      commandId: 'ledger-income-address',
      expectedRevision: edited.revision,
      edits: [{ kind: 'write_range', sheetId, address: 'D8', rows: [{ values: [2500] }] }],
    };
    const { workbook: latest } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', incomeEdit),
    );
    const { revision: newest } = latest;
    expect(
      data(
        await studio.call('workbook_read', {
          ...read,
          address: 'C8:E9',
          revision: newest,
        }),
      ),
    ).toMatchObject({
      rows: [
        { rowNumber: 8, values: [null, 2500, 10900] },
        { rowNumber: 9, values: [3100, 14000, 10900] },
      ],
      presentation: { charts: [{ chartId, position: 'H5' }] },
    });
    expect(
      data(
        await studio.call('workbook_read', {
          action: 'range',
          workbookId,
          sheetId: summary.sheetId,
          address: 'A2',
          revision: newest,
        }),
      ),
    ).toMatchObject({ rows: [{ values: [10900] }] });

    const rejected = await studio.call('workbook_manage', {
      ...incomeEdit,
      commandId: 'ledger-invalid-batch',
      expectedRevision: newest,
      edits: [
        { kind: 'write_range', sheetId, address: 'D8', rows: [{ values: [9999] }] },
        { kind: 'delete_chart', sheetId, chartId: 'missing-chart' },
      ],
    });
    expect(rejected.isError).toBe(true);
    const failedBatch = await studio.call('workbook_batch', {
      workbookId,
      commandId: 'rollback-chart-missing',
      expectedRevision: newest,
      edits: [
        { kind: 'write_range', sheetId, address: 'D8', rows: [{ values: [9999] }] },
        { kind: 'delete_chart', sheetId, chartId: 'missing-chart' },
      ],
    });
    expect(failedBatch.isError).toBe(true);
    expect(data(await studio.call('workbook_read', { ...read, address: 'D8' }))).toMatchObject({
      revision: newest,
      rows: [{ values: [2500] }],
    });
  } finally {
    await studio.close();
  }
});

interface FoundCell {
  readonly sheetId: string;
  readonly address: string;
  readonly rowId?: string;
  readonly columnId: string;
  readonly value: CellValue;
}
interface FindResult {
  readonly revision: string;
  readonly matches: readonly FoundCell[];
  readonly nextCursor?: string;
}

test('finds a ledger entry by text and uses the matching row ID to write exactly one cell', async () => {
  const studio = await connect();
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const ledger = sheets[0];
    assert.ok(ledger);
    const { sheetId, columns } = ledger;
    const income = columns[3];
    assert.ok(income);
    const found = data<FindResult>(
      await studio.call('workbook_read', {
        action: 'find',
        workbookId,
        sheetId,
        address: 'A2:A9',
        query: '尾款',
      }),
    );
    expect(found).toMatchObject({
      revision,
      matches: [
        {
          sheetId,
          address: 'A8',
          rowNumber: 8,
          columnNumber: 1,
          rowId: expect.any(String),
          columnId: columns[0]?.columnId,
          value: '验收尾款',
        },
      ],
    });
    const [match] = found.matches;
    assert.ok(match?.rowId);
    expect(found.nextCursor).toBeUndefined();
    const { workbook: now } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'set_cells',
        commandId: 'find-ledger-income',
        workbookId,
        sheetId,
        expectedRevision: found.revision,
        cells: [{ rowId: match.rowId, columnId: income.columnId, value: 2500 }],
      }),
    );
    expect(
      data(
        await studio.call('workbook_read', {
          action: 'range',
          workbookId,
          sheetId,
          address: 'A7:E9',
          revision: now.revision,
        }),
      ),
    ).toMatchObject({
      rows: [
        { values: ['场地费用', '支出', 900, null, 8400] },
        { values: ['验收尾款', '收入', null, 2500, 10900] },
        { values: ['合计', '=E7+D8-C8', 3100, 14000, 10900] },
      ],
    });
    expect(
      data(
        await studio.call('workbook_read', {
          action: 'find',
          workbookId,
          sheetId,
          address: 'B8:E9',
          query: 'D8-C8',
          matchIn: 'formula',
        }),
      ),
    ).toMatchObject({
      matches: [
        {
          address: 'E8',
          formula: '=E7+D8-C8',
          value: 10900,
          matchedValue: false,
          matchedFormula: true,
        },
      ],
    });
    expect(
      data(
        await studio.call('workbook_read', {
          action: 'find',
          workbookId,
          sheetId,
          address: 'B8:E9',
          query: 'D8-C8',
          matchIn: 'value',
        }),
      ),
    ).toMatchObject({
      matches: [{ address: 'B9', value: '=E7+D8-C8', matchedFormula: false }],
    });
    expect(
      data(
        await studio.call('workbook_read', {
          action: 'find',
          workbookId,
          sheetId,
          address: 'A1:E1',
          query: '收入金额',
        }),
      ),
    ).toMatchObject({ matches: [{ address: 'D1', columnId: income.columnId }] });
  } finally {
    await studio.close();
  }
});

test('keeps search pagination on the original revision across edits and enforces scope and ownership', async () => {
  const studio = await connect();
  const other = await connect('unrelated-workbook-owner');
  try {
    const { workbookId, revision, sheets } = await ledgerFixture(studio);
    const ledger = sheets[0];
    const summary = sheets[1];
    assert.ok(ledger && summary);
    const search = { action: 'find', workbookId, query: '10400', pageSize: 1 };
    const first = data<FindResult>(await studio.call('workbook_read', search));
    expect(first).toMatchObject({
      revision,
      matches: [{ sheetId: ledger.sheetId, address: 'E8' }],
    });
    assert.ok(first.nextCursor);
    const { workbook: head } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'apply_batch',
        commandId: 'find-paging-edit',
        workbookId,
        expectedRevision: first.revision,
        edits: [
          {
            kind: 'write_range',
            sheetId: ledger.sheetId,
            address: 'D8',
            rows: [{ values: [2500] }],
          },
        ],
      }),
    );
    const listing = await studio.call('workbook_read', { ...search, cursor: first.nextCursor });
    const second = data<FindResult>(listing);
    expect(second).toMatchObject({
      revision,
      matches: [{ sheetId: ledger.sheetId, address: 'E9' }],
    });
    assert.ok(second.nextCursor);
    const last = data<FindResult>(
      await studio.call('workbook_read', {
        ...search,
        cursor: second.nextCursor,
      }),
    );
    expect(last).toMatchObject({
      revision,
      matches: [{ sheetId: summary.sheetId, address: 'A2' }],
    });
    expect(last.nextCursor).toBeUndefined();
    expect(data(await studio.call('workbook_read', search))).toMatchObject({
      revision: head.revision,
      matches: [],
    });
    expect(data(await studio.call('workbook_read', { ...search, revision }))).toEqual(first);

    const mismatch = await studio.call('workbook_read', {
      ...search,
      revision: head.revision,
      cursor: first.nextCursor,
    });
    expect(mismatch.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    const different = await studio.call('workbook_read', {
      ...search,
      query: '10900',
      cursor: first.nextCursor,
    });
    expect(different.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
    expect((await other.call('workbook_read', search)).structuredContent).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });
  } finally {
    await Promise.all([studio.close(), other.close()]);
  }
});

test('includes workbooks in project searches and resolves their project tags', async () => {
  const studio = await connect();
  try {
    const result = await studio.call('artifact_manage', {
      action: 'create',
      commandId: 'create-protocol-project',
      title: '协议白板',
      hostRef: { hostId: 'local', projectId: 'protocol', label: '联调项目' },
      purposeNames: ['评审'],
    });
    const { artifact } = data<{ artifact: TaggedProjectArtifact }>(result);
    const { projectId } = artifact;
    const tagId = artifact.tags[0]?.tagId;
    const { workbook } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'create',
        commandId: 'create-tagged-workbook',
        title: '联调手册',
        projectId,
        tagIds: [tagId],
      }),
    );
    expect(
      data(await studio.call('artifact_list', { projectId, query: '联调手册' })),
    ).toMatchObject({
      artifacts: [{ id: workbook.workbookId, type: 'workbook', tags: [{ tagId }] }],
    });
    expect(
      data(
        await studio.call('artifact_tag_list', {
          projectId,
          workKind: 'workbook',
          workId: workbook.workbookId,
        }),
      ),
    ).toMatchObject({ tags: [{ tagId, name: '评审' }] });
  } finally {
    await studio.close();
  }
});

test('exports only the requested saved workbook revision to the host-owned destination', async () => {
  const files: Uint8Array[] = [];
  const storeFile: ExportWriter = async (name, bytes) => {
    files.push(bytes);
    return 'exports/' + name;
  };
  const studio = await connect(owner, storeFile);
  const other = await connect('other-workbook-owner', storeFile);
  try {
    const { workbook } = data<{ workbook: WorkbookHead }>(
      await studio.call('workbook_manage', {
        action: 'create',
        commandId: 'export-ledger',
        title: '收支核对',
        sheets: [{ name: '明细', columnNames: ['金额'], rows: [{ values: [2000] }] }],
      }),
    );
    const request = { workbookId: workbook.workbookId, revision: workbook.revision };
    expect((await other.call('workbook_export', request)).isError).toBe(true);
    expect((await studio.call('workbook_export', { ...request, revision: '999' })).isError).toBe(
      true,
    );
    expect(files).toHaveLength(0);
    expect(data(await studio.call('workbook_export', request))).toMatchObject({
      kind: 'file',
      workbookId: workbook.workbookId,
      revision: workbook.revision,
      filename: '收支核对.xlsx',
      downloadPath: 'exports/收支核对.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    expect(files).toHaveLength(1);
    expect(Array.from(files[0]!.subarray(0, 2))).toEqual([80, 75]);
    expect(
      data(await studio.call('workbook_export', { ...request, format: 'html' })),
    ).toMatchObject({
      filename: '收支核对.html',
      mimeType: 'text/html',
      revision: workbook.revision,
    });
    expect(new TextDecoder().decode(files[1])).toContain('2000');
  } finally {
    await studio.close();
    await other.close();
  }
});
