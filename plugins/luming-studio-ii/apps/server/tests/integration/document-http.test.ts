import assert from 'node:assert/strict';
import {
  BoardCatalogService,
  BoardSortOrder,
  CatalogPurposeAction,
  CatalogDocumentPreviewLineKind,
  CatalogTagMatch,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  DocumentLifecycleAction,
  DocumentService,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { expect, test } from 'vitest';
import { removeDocumentPreviewColumn } from '../support/catalog-lifecycle-database.js';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const actor = 'document-owner';
const server = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  if (id === 'guest') {
    return { id: actor, guestScope: 'lan' };
  }

  return typeof id === 'string' ? { id } : undefined;
});
const documentRpc = DocumentService.method;
const catalog = BoardCatalogService.method;
const blocksJson = JSON.stringify({
  blocks: [
    { id: 'receiver', kind: 'heading', level: 1, text: '接收流程' },
    { id: 'failure', kind: 'heading', level: 2, text: '异常处理' },
    { id: 'checksum', kind: 'heading', level: 3, text: '校验失败' },
    { id: 'discard', kind: 'text', markdown: '丢弃当前帧。' },
  ],
});

test('lists a bounded document preview from the latest save, including existing documents', async () => {
  const initial = {
    blocks: [
      { id: 'title', kind: 'heading', level: 1, text: '异常处理' },
      { id: 'rule', kind: 'text', markdown: '**丢弃** [损坏帧](https://example.test/frame)。' },
      { id: 'cases', kind: 'table', headers: ['用例', '预期'], rows: [['V07', '忽略']] },
      { id: 'long', kind: 'text', markdown: '编'.repeat(120) },
      { id: 'task', kind: 'task', title: 'T-07 验收', markdown: '只输出后一帧。' },
      { id: 'later', kind: 'text', markdown: '本段超出封面范围。' },
    ],
  };
  const { document } = await callWhiteboard(server.address, actor, documentRpc.createDocument, {
    title: '通讯协议手册',
    commandId: 'create-preview',
    blocksJson: JSON.stringify(initial),
  });
  assert.ok(document?.entry);
  const { documentId } = document.entry;
  const kind = CatalogDocumentPreviewLineKind;
  const lines = [
    { kind: kind.HEADING, text: '异常处理' },
    { kind: kind.TEXT, text: '丢弃 损坏帧。' },
    { kind: kind.TABLE, text: '用例 · 预期' },
    { kind: kind.TEXT, text: '编'.repeat(96) + '…' },
    { kind: kind.HEADING, text: 'T-07 验收' },
  ];
  const query = { kinds: [CatalogWorkKind.DOCUMENT], pageSize: 20 };
  const listed = (owner = actor) => callWhiteboard(server.address, owner, catalog.listWorks, query);
  const card = (revision: bigint) => ({
    item: { case: 'document', value: { documentId, headRevision: revision, preview: { lines } } },
  });
  expect((await listed()).items).toMatchObject([card(0n)]);
  expect((await listed('outsider')).items).toEqual([]);

  const save = (commandId: string, expectedRevision: bigint, body: string) =>
    callWhiteboard(server.address, actor, documentRpc.updateDocument, {
      commandId,
      documentId,
      expectedRevision,
      blocksJson: body,
    });
  await save('edit-preview', 0n, JSON.stringify(initial).replace('异常处理', '处理流程'));
  lines[0] = { kind: kind.HEADING, text: '处理流程' };
  expect((await listed()).items).toMatchObject([card(1n)]);
  removeDocumentPreviewColumn(server.databasePath);
  await server.restart();
  expect((await listed()).items).toMatchObject([card(1n)]);
  const folder = await callWhiteboard(server.address, actor, catalog.listFolder, {
    includeDocuments: true,
    pageSize: 20,
  });
  expect(folder.items.find(({ item }) => item.case === 'document')).toMatchObject(card(1n));

  const emoji = '📘'.repeat(96);
  const edited = {
    blocks: [
      { kind: 'heading', id: 'empty', level: 1, text: '   ' },
      { kind: 'heading', id: 'exact', level: 2, text: emoji },
      { kind: 'heading', id: 'long', level: 2, text: emoji + '其余标题' },
      {
        kind: 'table',
        id: 'table',
        headers: ['', ''],
        rows: [
          ['', ''],
          ['第一行', '有效值'],
        ],
      },
    ],
  };
  await save('bounded-preview', 1n, JSON.stringify(edited));
  expect((await listed()).items[0]?.item.value).toMatchObject({
    preview: {
      lines: [
        { kind: kind.HEADING, text: emoji },
        { kind: kind.HEADING, text: emoji + '…' },
        { kind: kind.TABLE, text: '第一行 · 有效值' },
      ],
    },
  });
  await save('clear-preview', 2n, '{"blocks":[]}');
  expect((await listed()).items[0]?.item.value).not.toHaveProperty('preview');
});

test('keeps stable revision, read access and command replay after restart', async () => {
  const command = { commandId: 'create-handbook', title: '通讯协议手册', blocksJson };
  const { document } = await callWhiteboard(
    server.address,
    actor,
    documentRpc.createDocument,
    command,
  );
  assert.ok(document?.entry);
  const { documentId } = document.entry;
  const changed = blocksJson.replace('丢弃当前帧。', '丢弃当前帧，继续读下一帧。');
  const update = { documentId, commandId: 'update', expectedRevision: 0n, blocksJson: changed };
  const { document: updated } = await callWhiteboard(
    server.address,
    actor,
    documentRpc.updateDocument,
    update,
  );
  expect(updated?.revision).toBe(1n);

  await server.restart();

  const replayedCreate = await callWhiteboard(
    server.address,
    actor,
    documentRpc.createDocument,
    command,
  );
  expect(replayedCreate.document).toEqual(document);
  const replayedUpdate = await callWhiteboard(
    server.address,
    actor,
    documentRpc.updateDocument,
    update,
  );
  expect(replayedUpdate.document).toEqual(updated);
  const catalogPage = await callWhiteboard(
    server.address,
    actor,
    documentRpc.listDocumentRevisions,
    {
      documentId,
      pageSize: 1,
    },
  );
  expect(catalogPage.nextBeforeRevision).toBe(1n);
  const versionZero = await callWhiteboard(server.address, actor, documentRpc.readDocument, {
    documentId,
    revision: 0n,
  });
  expect(versionZero.document?.blocksJson).toBe(blocksJson);
  const latest = await callWhiteboard(server.address, actor, documentRpc.readDocument, {
    documentId,
  });
  expect(latest.document?.blocksJson).toBe(changed);
  const stale = await sendWhiteboardRequest(server.address, actor, documentRpc.updateDocument, {
    ...update,
    commandId: 'stale',
  });
  expect(stale.status).toBe(409);
  const hidden = await sendWhiteboardRequest(server.address, 'outsider', documentRpc.readDocument, {
    documentId,
    revision: 0n,
  });
  expect(hidden.status).toBe(404);
  const guest = await sendWhiteboardRequest(server.address, 'guest', documentRpc.readDocument, {
    documentId,
    revision: 0n,
  });
  expect(guest.status).toBe(403);
});

test('rejects invalid blocks without creating a revision', async () => {
  const { document } = await callWhiteboard(server.address, actor, documentRpc.createDocument, {
    commandId: 'create-empty',
    title: 'Empty',
  });
  assert.ok(document?.entry);
  const { documentId } = document.entry;
  const invalid = await sendWhiteboardRequest(server.address, actor, documentRpc.updateDocument, {
    documentId,
    commandId: 'invalid',
    expectedRevision: 0n,
    blocksJson: blocksJson.replace('"level":3', '"level":9'),
  });
  expect(invalid.status).toBe(400);
  const latest = await callWhiteboard(server.address, actor, documentRpc.readDocument, {
    documentId,
  });
  expect(latest.document?.revision).toBe(0n);
  expect(latest.document?.blocksJson).toBe('{"blocks":[]}');
});

test('lists tagged documents and cascades folder trash, restore and purge', async () => {
  const { document: project } = await callWhiteboard(
    server.address,
    actor,
    documentRpc.createDocument,
    {
      commandId: 'create-project-root',
      title: '项目说明',
      hostRef: { hostId: 'host', projectId: 'protocol', label: '协议' },
    },
  );
  const projectId = project?.entry?.projectId;
  assert.ok(projectId);
  const folderId = 'protocol-handbook';
  await callWhiteboard(server.address, actor, catalog.createFolder, {
    projectId,
    folderId,
    name: '手册',
  });
  const { document } = await callWhiteboard(server.address, actor, documentRpc.createDocument, {
    commandId: 'create-nested',
    title: '测试手册',
    folderId,
    blocksJson,
  });
  assert.ok(document?.entry);
  const { documentId } = document.entry;
  const { purpose } = await callWhiteboard(server.address, actor, catalog.managePurpose, {
    action: CatalogPurposeAction.CREATE,
    name: '协议',
    projectId,
    commandId: 'tag-document',
    workKind: CatalogWorkKind.DOCUMENT,
    workId: documentId,
  });
  assert.ok(purpose);

  const lookup = { projectId, order: BoardSortOrder.RECENT, pageSize: 20 };
  const legacy = await callWhiteboard(server.address, actor, catalog.listWorks, lookup);
  expect(legacy.items).toEqual([]);
  const folder = await callWhiteboard(server.address, actor, catalog.listFolder, {
    folderId,
    pageSize: 20,
    includeDocuments: true,
  });
  expect(folder.items[0]?.item.case).toBe('document');
  const { items } = await callWhiteboard(server.address, actor, catalog.listWorks, {
    ...lookup,
    kinds: [CatalogWorkKind.DOCUMENT],
    tagFilter: { ids: [purpose.purposeId], match: CatalogTagMatch.ALL },
  });
  expect(items.map(({ item }) => item)).toEqual([
    expect.objectContaining({ case: 'document', value: expect.objectContaining({ documentId }) }),
  ]);

  const previewDelete = async () => {
    const { preview } = await callWhiteboard(server.address, actor, catalog.previewFolderDelete, {
      folderId,
    });
    assert.ok(preview);
    expect(preview.recursive?.documents).toBe(1);
    return preview.version;
  };
  const trash = (commandId: string, expectedVersion: string) =>
    callWhiteboard(server.address, actor, catalog.deleteFolder, {
      folderId,
      commandId,
      expectedVersion,
      recursive: true,
    });
  const gone = () =>
    sendWhiteboardRequest(server.address, actor, documentRpc.readDocument, { documentId });
  const first = await trash('trash-one', await previewDelete());
  assert.ok(first.batch);
  expect(first.batch.counts?.documents).toBe(1);
  expect((await gone()).status).toBe(404);
  const restoreIndependently = await sendWhiteboardRequest(
    server.address,
    actor,
    documentRpc.manageDocument,
    {
      documentId,
      commandId: 'restore-alone',
      expectedEntryVersion: 1n,
      operation: { case: 'lifecycle', value: DocumentLifecycleAction.RESTORE },
    },
  );
  expect(restoreIndependently.status).toBe(409);

  await callWhiteboard(server.address, actor, catalog.restoreFolder, {
    batchId: first.batch.batchId,
    commandId: 'restore-folder',
  });
  expect((await gone()).status).toBe(200);

  const second = await trash('trash-two', await previewDelete());
  assert.ok(second.batch);
  const { preview } = await callWhiteboard(server.address, actor, catalog.previewFolderPurge, {
    batchId: second.batch.batchId,
  });
  assert.ok(preview);
  expect(preview.counts?.documents).toBe(1);
  const { receipt } = await callWhiteboard(server.address, actor, catalog.purgeFolder, {
    batchId: second.batch.batchId,
    commandId: 'purge-folder',
    expectedVersion: preview.version,
  });
  expect(receipt?.counts?.documents).toBe(1);
  expect((await gone()).status).toBe(404);
});
