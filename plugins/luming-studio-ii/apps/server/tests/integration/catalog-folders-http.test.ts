import assert from 'node:assert/strict';
import {
  BoardCatalogService,
  BoardLifecycleAction,
  CatalogRejectionReason,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { WhiteboardService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import {
  catalogRowCounts,
  folderReceiptInsertFailure,
  rejectCatalogFolderReceiptInserts,
} from '../support/catalog-database.js';
import { grantCatalogEditor } from '../support/catalog-lifecycle-database.js';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const owner = 'folders-owner';
const outsider = 'folders-outsider';
const parentId = 'f1000000-0000-4000-8000-000000000001';
const childId = 'f1000000-0000-4000-8000-000000000002';
const foreignId = 'f1000000-0000-4000-8000-000000000003';
const {
  createBoard,
  createFolder,
  getCatalogCommandReceipt,
  listBoards,
  listFolder,
  renameFolder,
  manageBoard,
  moveBoardToFolder,
} = BoardCatalogService.method;
const { getBoardScene } = WhiteboardService.method;
const server = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  switch (id) {
    case 'agent':
      return { id: owner, kind: 'agent' };
    case 'agent-create':
      return { id: owner, kind: 'agent', creationAuthorId: 'folders-creation-agent' };
    case 'guest':
      return { id: owner, guestScope: 'lan' };
    case owner:
    case outsider:
      return { id };
    case undefined:
    default:
      return undefined;
  }
});

function addFolder(folderId: string, name: string, parentFolderId?: string, actorId = owner) {
  return callWhiteboard(server.address, actorId, createFolder, { folderId, name, parentFolderId });
}

async function addBoard(title: string, actorId = owner) {
  const { receipt } = await callWhiteboard(server.address, actorId, createBoard, {
    commandId: 'create-' + title,
    title,
  });
  assert.ok(receipt?.outcome.case === 'created');

  return receipt.outcome.value;
}

function contents(folderId?: string, actorId = owner) {
  return callWhiteboard(server.address, actorId, listFolder, { folderId, pageSize: 20 });
}

function place(boardId: string, folderId?: string) {
  return callWhiteboard(server.address, owner, moveBoardToFolder, { boardId, folderId });
}

async function catalogCursor() {
  return (await callWhiteboard(server.address, owner, listBoards, { pageSize: 20 })).catalogCursor;
}

test('persists nested folders and placement without changing the board or its catalog version', async () => {
  const board = await addBoard('机房设计');
  const { boardId } = board;
  const firstScene = await callWhiteboard(server.address, owner, getBoardScene, { boardId });
  expect((await contents()).items[0]?.item).toMatchObject({ case: 'board', value: { boardId } });

  const oldCursor = await catalogCursor();
  const parent = await addFolder(parentId, '  交付  ');
  expect(parent.folder).toMatchObject({ folderId: parentId, name: '交付' });
  const createdCursor = await catalogCursor();
  expect(createdCursor).not.toBe(oldCursor);
  await addFolder(parentId, '交付');
  expect(await catalogCursor()).toBe(createdCursor);

  await addFolder(childId, '二级', parentId);
  const beforeMove = await catalogCursor();
  expect(await place(boardId, childId)).toMatchObject({ boardId, folderId: childId });
  const afterMove = await catalogCursor();
  expect(afterMove).not.toBe(beforeMove);
  await place(boardId, childId);
  expect(await catalogCursor()).toBe(afterMove);

  await callWhiteboard(server.address, owner, renameFolder, { folderId: parentId, name: '交付中' });
  const retried = await addFolder(parentId, '交付');
  expect(retried.folder?.name).toBe('交付中');
  await server.restart();
  const nested = await contents(childId);
  expect(nested.path.map(({ folderId, name }) => ({ folderId, name }))).toEqual([
    { folderId: parentId, name: '交付中' },
    { folderId: childId, name: '二级' },
  ]);
  expect(nested.items).toMatchObject([
    { item: { case: 'board', value: { ...board, previewRevision: 0n } } },
  ]);
  expect((await contents()).items.map(({ item }) => item.case)).toEqual(['folder']);
  expect(await callWhiteboard(server.address, owner, getBoardScene, { boardId })).toEqual(
    firstScene,
  );

  const returned = await place(boardId, '');
  expect(returned.boardId).toBe(boardId);
  expect(returned.folderId).toBeUndefined();
  expect((await contents(childId)).items).toEqual([]);
  expect((await contents()).items.at(-1)?.item).toMatchObject({
    case: 'board',
    value: { boardId },
  });
});

test('pages the mixed directory over folders and authorized active boards', async () => {
  await addFolder(parentId, 'Beta');
  await addFolder(childId, 'Alpha');
  const board = await addBoard('Board');
  const trashed = await addBoard('Trash');
  await addBoard('Foreign', outsider);
  await callWhiteboard(server.address, owner, manageBoard, {
    boardId: trashed.boardId,
    commandId: 'trash-folder-test',
    expectedEntryVersion: trashed.entryVersion,
    operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
  });

  const first = await callWhiteboard(server.address, owner, listFolder, { pageSize: 1 });
  const second = await callWhiteboard(server.address, owner, listFolder, {
    pageSize: 1,
    offset: first.nextOffset,
  });
  const last = await callWhiteboard(server.address, owner, listFolder, {
    pageSize: 1,
    offset: second.nextOffset,
  });

  expect(first.nextOffset).toBe(1);
  expect(second.nextOffset).toBe(2);
  expect(last.nextOffset).toBeUndefined();
  expect(first.path).toEqual([]);
  expect(first.items).toMatchObject([{ item: { case: 'folder', value: { folderId: childId } } }]);
  expect(second.items).toMatchObject([{ item: { case: 'folder', value: { folderId: parentId } } }]);
  expect(last.items).toMatchObject([
    { item: { case: 'board', value: { boardId: board.boardId } } },
  ]);
});

test('does not expose foreign directories or allow agents, guests or non-managing editors to move boards', async () => {
  await addFolder(parentId, 'Private');
  await addFolder(foreignId, 'Other', undefined, outsider);
  const board = await addBoard('Shared');
  grantCatalogEditor(server.databasePath, board.boardId, outsider);
  await place(board.boardId, parentId);
  const { items } = await contents(undefined, outsider);
  expect(items).toMatchObject([
    { item: { case: 'folder', value: { folderId: foreignId } } },
    { item: { case: 'board', value: { boardId: board.boardId, canManage: false } } },
  ]);

  const forbidden = [
    await sendWhiteboardRequest(server.address, outsider, listFolder, {
      folderId: parentId,
      pageSize: 1,
    }),
    await sendWhiteboardRequest(server.address, outsider, moveBoardToFolder, {
      boardId: board.boardId,
      folderId: foreignId,
    }),
    await sendWhiteboardRequest(server.address, 'agent', moveBoardToFolder, {
      boardId: board.boardId,
    }),
    await sendWhiteboardRequest(server.address, 'guest', createFolder, {
      folderId: childId,
      name: 'Denied',
    }),
    await sendWhiteboardRequest(server.address, 'guest', createBoard, {
      commandId: 'guest-create-denied',
      title: 'Denied',
      folderId: parentId,
    }),
  ];

  for (const response of forbidden) {
    expect(response.status).toBe(403);
    expect(await response.text()).toBe('');
  }

  const hidden = [
    await sendWhiteboardRequest(server.address, outsider, renameFolder, {
      folderId: parentId,
      name: 'Denied',
    }),
    await sendWhiteboardRequest(server.address, outsider, createFolder, {
      folderId: childId,
      parentFolderId: parentId,
      name: 'Denied',
    }),
    await sendWhiteboardRequest(server.address, owner, moveBoardToFolder, {
      boardId: board.boardId,
      folderId: foreignId,
    }),
    await sendWhiteboardRequest(server.address, owner, moveBoardToFolder, {
      boardId: board.boardId,
      folderId: childId,
    }),
    await sendWhiteboardRequest(server.address, owner, moveBoardToFolder, {
      boardId: 'missing-board',
      folderId: parentId,
    }),
  ];

  for (const response of hidden) {
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
  }

  expect((await contents(parentId)).items[0]?.item).toMatchObject({
    case: 'board',
    value: { boardId: board.boardId },
  });
  expect(server.errors).toHaveLength(0);
});

test('creates a board in its target and replays the original receipt after moving it', async () => {
  await addFolder(parentId, '原始位置');
  const request = { commandId: 'create-in-folder', title: ' 目录白板 ', folderId: parentId };
  const original = await callWhiteboard(server.address, 'agent-create', createBoard, request);
  const receipt = original.receipt;
  assert.ok(receipt?.outcome.case === 'created');
  const { boardId } = receipt.outcome.value;
  expect(receipt.folderId).toBe(parentId);
  expect((await contents()).items.map(({ item }) => item.case)).toEqual(['folder']);
  expect((await contents(parentId)).items[0]?.item).toMatchObject({
    case: 'board',
    value: { boardId, title: '目录白板' },
  });

  await place(boardId);
  await server.restart();
  const saved = await callWhiteboard(server.address, owner, getCatalogCommandReceipt, {
    commandId: request.commandId,
  });
  expect(saved.result).toEqual({ case: 'receipt', value: receipt });
  expect(
    await callWhiteboard(server.address, owner, createBoard, {
      ...request,
      title: '目录白板',
    }),
  ).toEqual(original);

  for (const changed of [{ folderId: undefined }, { title: '新标题' }]) {
    const conflicting = await callWhiteboard(server.address, owner, createBoard, {
      ...request,
      ...changed,
    });
    expect(conflicting.receipt?.outcome).toMatchObject({
      case: 'rejected',
      value: { reason: CatalogRejectionReason.COMMAND_ID_REUSE },
    });
  }
  expect((await contents(parentId)).items).toEqual([]);
  expect((await contents()).items.at(-1)?.item).toMatchObject({
    case: 'board',
    value: { boardId },
  });
});

test('rejects missing or private creation targets without writing a board or receipt', async () => {
  await addFolder(foreignId, '他人目录', undefined, outsider);
  const before = catalogRowCounts(server.databasePath);
  const request = { commandId: 'create-missing-folder', title: '目录不存在' };

  for (const folderId of [foreignId, childId, 'invalid-folder!']) {
    const response = await callWhiteboard(server.address, owner, createBoard, {
      ...request,
      folderId,
    });
    expect(response.receipt?.outcome).toMatchObject({
      case: 'rejected',
      value: { reason: CatalogRejectionReason.FOLDER_NOT_FOUND },
    });
    expect(response.receipt?.folderId).toBeUndefined();
  }
  expect(catalogRowCounts(server.databasePath)).toEqual(before);
  expect((await contents()).items).toEqual([]);
});

test('rolls back a folder creation receipt failure after registering and placing the board', async () => {
  await addFolder(parentId, '失败测试目录');
  const before = catalogRowCounts(server.databasePath);
  rejectCatalogFolderReceiptInserts(server.databasePath);
  const commandId = 'create-folder-receipt-rollback';
  const response = await sendWhiteboardRequest(server.address, owner, createBoard, {
    commandId,
    title: '不能残留',
    folderId: parentId,
  });
  expect(response.status).toBe(500);
  expect(server.errors[0]).toMatchObject({ message: folderReceiptInsertFailure });
  expect(catalogRowCounts(server.databasePath)).toEqual(before);
  expect((await contents(parentId)).items).toEqual([]);
  const lookup = await callWhiteboard(server.address, owner, getCatalogCommandReceipt, {
    commandId,
  });
  expect(lookup.result).toMatchObject({ case: 'notRecorded', value: { commandId } });
});
