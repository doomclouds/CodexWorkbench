import assert from 'node:assert/strict';
import {
  WorkbookLifecycleAction,
  WorkbookService,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { expect, test } from 'vitest';
import { callWhiteboard, sendWhiteboardRequest } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const methods = WorkbookService.method;
const owner = 'workbook-note-owner';
const visitor = 'workbook-note-visitor';
const range = { startRow: 1, endRow: 4, startColumn: 0, endColumn: 1 };
const blankRange = { startRow: 35, endRow: 35, startColumn: 13, endColumn: 19 };

async function createFixture() {
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'create-note-fixture',
    title: '表格备注协议验收',
    sheets: [
      { name: '预算', columnNames: ['项目', '金额'], rows: [] },
      { name: '汇总', columnNames: ['总计'], rows: [] },
    ],
  });
  assert.ok(workbook?.revision !== undefined);
  const [first, second] = workbook.sheets;
  assert.ok(first && second);
  return {
    workbook,
    first,
    second,
    input: {
      commandId: 'note-selection',
      workbookId: workbook.workbookId,
      sheetId: first.sheetId,
      revision: workbook.revision,
      range,
      text: ' 请把这两个区域的金额统一加两位小数。 ',
    },
  };
}

test('persists noncontiguous workbook notes without changing the head and replays commands', async () => {
  const { workbook, first, second, input } = await createFixture();
  const selected = { ...input, ranges: [range, blankRange] };
  const { note } = await callWhiteboard(
    server.address,
    owner,
    methods.createWorkbookNote,
    selected,
  );
  assert.ok(note);
  expect(note).toMatchObject({
    workbookId: workbook.workbookId,
    sheetId: first.sheetId,
    revision: workbook.revision,
    range,
    ranges: [range, blankRange],
    text: input.text.trim(),
  });
  expect(
    await callWhiteboard(server.address, owner, methods.createWorkbookNote, selected),
  ).toMatchObject({ note });
  const changed = await sendWhiteboardRequest(server.address, owner, methods.createWorkbookNote, {
    ...selected,
    ranges: [blankRange],
  });
  expect(changed.status).toBe(409);
  const { workbook: afterNote } = await callWhiteboard(server.address, owner, methods.getWorkbook, {
    workbookId: workbook.workbookId,
  });
  expect(afterNote).toMatchObject({
    revision: workbook.revision,
    entryVersion: workbook.entryVersion,
  });
  const { workbook: afterEdit } = await callWhiteboard(
    server.address,
    owner,
    methods.updateWorkbook,
    {
      workbookId: workbook.workbookId,
      commandId: 'update-sheet-with-note',
      expectedRevision: workbook.revision,
      operation: { case: 'renameSheet', value: { sheetId: first.sheetId, name: '年度预算' } },
    },
  );
  expect(afterEdit?.revision).toBe(1n);
  const stale = await sendWhiteboardRequest(server.address, owner, methods.createWorkbookNote, {
    ...selected,
    commandId: 'note-on-obsolete-selection',
  });
  expect(stale.status).toBe(409);
  expect(
    await callWhiteboard(server.address, owner, methods.createWorkbookNote, selected),
  ).toMatchObject({ note });
  await server.restart();
  expect(
    await callWhiteboard(server.address, owner, methods.getWorkbookNote, {
      workbookId: note.workbookId,
      noteId: note.noteId,
    }),
  ).toMatchObject({ note });
  expect(
    await callWhiteboard(server.address, owner, methods.listWorkbookNotes, input),
  ).toMatchObject({ notes: [note] });
  expect(
    await callWhiteboard(server.address, owner, methods.listWorkbookNotes, {
      workbookId: workbook.workbookId,
      sheetId: second.sheetId,
    }),
  ).toMatchObject({ notes: [] });
});

test('rejects invalid, inaccessible, stale and deleted workbook notes', async () => {
  const { workbook, input } = await createFixture();
  for (const invalid of [
    { revision: undefined },
    { text: '   ' },
    { range: undefined },
    { range: { ...range, endRow: 10_001 } },
  ]) {
    const result = await sendWhiteboardRequest(server.address, owner, methods.createWorkbookNote, {
      ...input,
      ...invalid,
    });
    expect(result.status).toBe(400);
  }
  const stale = await sendWhiteboardRequest(server.address, owner, methods.createWorkbookNote, {
    ...input,
    revision: 1n,
  });
  expect(stale.status).toBe(409);
  const unavailable = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.createWorkbookNote,
    {
      ...input,
      sheetId: 'other-workbook-sheet',
    },
  );
  expect(unavailable.status).toBe(404);
  const outsiderCreate = await sendWhiteboardRequest(
    server.address,
    visitor,
    methods.createWorkbookNote,
    input,
  );
  expect(outsiderCreate.status).toBe(404);
  const { note } = await callWhiteboard(server.address, owner, methods.createWorkbookNote, input);
  assert.ok(note);
  const identity = { workbookId: workbook.workbookId, noteId: note.noteId };
  const outsiderGet = await sendWhiteboardRequest(
    server.address,
    visitor,
    methods.getWorkbookNote,
    identity,
  );
  const outsiderList = await sendWhiteboardRequest(
    server.address,
    visitor,
    methods.listWorkbookNotes,
    identity,
  );
  const outsiderDelete = await sendWhiteboardRequest(
    server.address,
    visitor,
    methods.deleteWorkbookNote,
    identity,
  );
  expect([outsiderGet.status, outsiderList.status, outsiderDelete.status]).toEqual([404, 404, 404]);
  const { workbook: trashed } = await callWhiteboard(
    server.address,
    owner,
    methods.manageWorkbook,
    {
      workbookId: workbook.workbookId,
      expectedEntryVersion: workbook.entryVersion,
      commandId: 'trash-noted-workbook',
      operation: { case: 'lifecycle', value: WorkbookLifecycleAction.TRASH },
    },
  );
  const hidden = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.getWorkbookNote,
    identity,
  );
  expect(hidden.status).toBe(404);
  await callWhiteboard(server.address, owner, methods.manageWorkbook, {
    workbookId: workbook.workbookId,
    expectedEntryVersion: trashed?.entryVersion,
    commandId: 'restore-noted-workbook',
    operation: { case: 'lifecycle', value: WorkbookLifecycleAction.RESTORE },
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect(
      await callWhiteboard(server.address, owner, methods.deleteWorkbookNote, identity),
    ).toMatchObject({ noteId: note.noteId });
  }
  const deleted = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.getWorkbookNote,
    identity,
  );
  expect(deleted.status).toBe(404);
  const replay = await sendWhiteboardRequest(
    server.address,
    owner,
    methods.createWorkbookNote,
    input,
  );
  expect(replay.status).toBe(404);
  expect(
    await callWhiteboard(server.address, owner, methods.listWorkbookNotes, identity),
  ).toMatchObject({ notes: [] });
});
