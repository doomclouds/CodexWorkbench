import assert from 'node:assert/strict';
import {
  BoardCatalogService,
  BoardLifecycleAction,
  BoardSortOrder,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { expect, test } from 'vitest';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const owner = 'works-owner';
const outsider = 'works-outsider';
const folderId = 'f2000000-0000-4000-8000-000000000001';
const childId = 'f2000000-0000-4000-8000-000000000002';
const {
  createBoard,
  createFolder,
  listBoards,
  listFolder,
  listTrashedBoards,
  listWorks,
  manageBoard,
} = BoardCatalogService.method;
const { createHtmlPage, manageHtmlPage } = HtmlPageService.method;
const server = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  switch (id) {
    case 'agent':
      return { id: owner, kind: 'agent' };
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

let commandCount = 0;

function commandId(prefix: string): string {
  commandCount += 1;
  return prefix + '-' + commandCount;
}

async function addBoard(title: string, targetFolderId?: string) {
  const { receipt } = await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('add-board'),
    title,
    folderId: targetFolderId,
  });
  assert.ok(receipt?.outcome.case === 'created');

  return receipt.outcome.value;
}

async function addPage(title: string, id = owner, placement?: string) {
  const { page } = await callWhiteboard(server.address, id, createHtmlPage, {
    commandId: commandId('add-page'),
    title,
    source: '<!doctype html><p>Owned document</p>',
    folderId: placement,
  });
  assert.ok(page?.entry);

  return page.entry;
}

test('paginates folders and both work kinds after a single sort and keeps legacy folder reads', async () => {
  await callWhiteboard(server.address, owner, createFolder, { folderId, name: 'Design' });
  await callWhiteboard(server.address, owner, createFolder, {
    folderId: childId,
    name: 'Drafts',
    parentFolderId: folderId,
  });
  await callWhiteboard(server.address, outsider, createFolder, { folderId, name: 'Private' });
  const board = await addBoard('Canvas', folderId);
  const page = await addPage('Prototype', owner, folderId);
  await addPage('Foreign prototype', outsider, folderId);
  await callWhiteboard(server.address, owner, manageHtmlPage, {
    commandId: commandId('pin-page'),
    pageId: page.pageId,
    expectedEntryVersion: page.entryVersion,
    operation: { case: 'pinned', value: true },
  });

  const input = { folderId, includeHtmlPages: true, pageSize: 1 };
  const first = await callWhiteboard(server.address, owner, listFolder, input);
  expect(first.nextOffset).toBe(1);
  expect(first.path).toMatchObject([{ folderId, name: 'Design' }]);
  expect(first.items).toMatchObject([{ item: { case: 'folder', value: { folderId: childId } } }]);
  const second = await callWhiteboard(server.address, owner, listFolder, {
    ...input,
    offset: first.nextOffset,
  });
  expect(second.nextOffset).toBe(2);
  expect(second.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: page.pageId, folderId, pinned: true } } },
  ]);
  const third = await callWhiteboard(server.address, owner, listFolder, {
    ...input,
    offset: second.nextOffset,
  });
  expect(third.nextOffset).toBeUndefined();
  expect(third.items).toMatchObject([
    { item: { case: 'board', value: { boardId: board.boardId } } },
  ]);

  const legacy = await callWhiteboard(server.address, owner, listFolder, {
    folderId,
    pageSize: 20,
  });
  expect(legacy.items.map(({ item }) => item.case)).toEqual(['folder', 'board']);
  const foreign = await callWhiteboard(server.address, outsider, listFolder, {
    folderId,
    pageSize: 20,
    includeHtmlPages: true,
  });
  expect(foreign.items).toMatchObject([
    { item: { case: 'htmlPage', value: { title: 'Foreign prototype' } } },
  ]);
});

test('shares search, pins and owner trash across work kinds with scoped cursors', async () => {
  const board = await addBoard('Éclair');
  const before = await callWhiteboard(server.address, owner, listWorks, { pageSize: 20 });
  const page = await addPage('Éclair');
  const foreign = await addPage('Éclair', outsider);

  const query = '  éCLAIR  ';
  const request = { query, order: BoardSortOrder.TITLE, pageSize: 1 };
  const first = await callWhiteboard(server.address, owner, listWorks, request);
  expect(first.catalogCursor).not.toBe(before.catalogCursor);
  expect(first.items).toMatchObject([
    { item: { case: 'board', value: { boardId: board.boardId } } },
  ]);
  assert.ok(first.nextCursor);
  const second = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    cursor: first.nextCursor,
  });
  expect(second.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: page.pageId } } },
  ]);
  expect(second.nextCursor).toBeUndefined();
  const offsetPage = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    offset: 1,
  });
  expect(offsetPage.items).toEqual(second.items);

  const invalidCursors = [
    await sendWhiteboardRequest(server.address, outsider, listWorks, {
      ...request,
      cursor: first.nextCursor,
    }),
    await sendWhiteboardRequest(server.address, owner, listBoards, {
      ...request,
      cursor: first.nextCursor,
    }),
    await sendWhiteboardRequest(server.address, owner, listWorks, {
      ...request,
      cursor: first.nextCursor,
      trashed: true,
    }),
  ];

  for (const response of invalidCursors) {
    expect(response.status).toBe(400);
  }

  const pinned = await callWhiteboard(server.address, owner, manageHtmlPage, {
    commandId: commandId('pin-page'),
    pageId: page.pageId,
    expectedEntryVersion: page.entryVersion,
    operation: { case: 'pinned', value: true },
  });
  const pinnedWorks = await callWhiteboard(server.address, owner, listWorks, {
    query,
    pageSize: 20,
    pinnedOnly: true,
  });
  expect(pinnedWorks.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: page.pageId, pinned: true } } },
  ]);
  const recentWorks = await callWhiteboard(server.address, owner, listWorks, {
    query,
    pageSize: 20,
  });
  expect(recentWorks.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: page.pageId } } },
    { item: { case: 'board', value: { boardId: board.boardId } } },
  ]);

  await callWhiteboard(server.address, owner, manageBoard, {
    boardId: board.boardId,
    commandId: commandId('trash-board'),
    expectedEntryVersion: board.entryVersion,
    operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
  });
  assert.ok(pinned.entry);
  for (const [actor, entry] of [
    [owner, pinned.entry],
    [outsider, foreign],
  ] as const) {
    await callWhiteboard(server.address, actor, manageHtmlPage, {
      pageId: entry.pageId,
      commandId: commandId('trash-page'),
      expectedEntryVersion: entry.entryVersion,
      operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
    });
  }
  const active = await callWhiteboard(server.address, owner, listWorks, { query, pageSize: 20 });
  expect(active.items).toEqual([]);
  const trashHead = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    trashed: true,
  });
  assert.ok(trashHead.nextCursor);
  const trashTail = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    cursor: trashHead.nextCursor,
    trashed: true,
  });
  expect(trashTail.nextCursor).toBeUndefined();
  const trash = [...trashHead.items, ...trashTail.items];
  expect(trash.map((item) => item.item)).toMatchObject([
    { case: 'board', value: { boardId: board.boardId } },
    { case: 'htmlPage', value: { pageId: page.pageId } },
  ]);

  for (const item of trash) {
    expect(item.trashedAtMillis).toBeGreaterThan(0n);
  }
  const legacy = await callWhiteboard(server.address, owner, listTrashedBoards, {
    query,
    pageSize: 20,
  });
  expect(legacy.boards).toMatchObject([{ board: { boardId: board.boardId } }]);
});

test('rejects direct guest and agent work discovery requests', async () => {
  for (const actor of ['guest', 'agent']) {
    const response = await sendWhiteboardRequest(server.address, actor, listWorks, {
      pageSize: 20,
    });
    expect(response.status).toBe(403);
  }
});
