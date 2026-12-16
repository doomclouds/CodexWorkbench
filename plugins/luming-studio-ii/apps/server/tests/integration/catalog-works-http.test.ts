import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  BoardLifecycleAction,
  BoardSortOrder,
  CatalogPurposeAction,
  CatalogTagMatch,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { DocumentService } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import {
  WorkbookLifecycleAction,
  WorkbookService,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { expect, test } from 'vitest';
import {
  installLegacyWorkTagConstraints,
  removeWorkbookCardPreviewTable,
  setCatalogEntryTimes,
} from '../support/catalog-lifecycle-database.js';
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
  listWorkTags,
  listWorks,
  manageBoard,
  managePurpose,
  resolveProject,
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

test('naturally orders folders and all work kinds before paginating the project root', async () => {
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('root-page'),
    hostRef: { hostId: 'local', projectId: 'ordered', label: '作品集' },
    title: '第 11 章',
    source: '<p>11</p>',
  });
  const projectId = page?.entry?.projectId;
  assert.ok(projectId);
  for (const [id, name] of [
    [folderId, '目录 10'],
    [childId, '目录 2'],
  ] as const) {
    await callWhiteboard(server.address, owner, createFolder, { folderId: id, projectId, name });
  }
  await addBoard('第 1 章', childId);
  await addBoard('第 2 章', projectId);
  await callWhiteboard(server.address, owner, WorkbookService.method.createWorkbook, {
    commandId: commandId('root-workbook'),
    projectId,
    title: '第 10 章',
  });
  await callWhiteboard(server.address, owner, DocumentService.method.createDocument, {
    commandId: commandId('root-document'),
    projectId,
    title: '第 3 章',
  });

  const input = {
    projectId,
    includeHtmlPages: true,
    includeWorkbooks: true,
    includeDocuments: true,
    pageSize: 3,
  };
  const first = await callWhiteboard(server.address, owner, listFolder, input);
  expect(first.nextOffset).toBe(3);
  const second = await callWhiteboard(server.address, owner, listFolder, {
    ...input,
    offset: first.nextOffset,
  });
  expect(second.nextOffset).toBeUndefined();
  expect([...first.items, ...second.items]).toMatchObject([
    { item: { case: 'folder', value: { folderId: childId } } },
    { item: { case: 'folder', value: { folderId } } },
    { item: { case: 'board', value: { title: '第 2 章' } } },
    { item: { case: 'document', value: { title: '第 3 章' } } },
    { item: { case: 'workbook', value: { title: '第 10 章' } } },
    { item: { case: 'htmlPage', value: { title: '第 11 章' } } },
  ]);
});

test('orders nested works by title, then modification time and stable ID across reloads', async () => {
  await callWhiteboard(server.address, owner, createFolder, { folderId, name: '章节' });
  const first = await addBoard('同名', folderId);
  const second = await addBoard('同名', folderId);
  const latest = await addBoard('同名', folderId);
  setCatalogEntryTimes(server.databasePath, [
    { boardId: first.boardId, updatedAtMillis: 100 },
    { boardId: second.boardId, updatedAtMillis: 100 },
    { boardId: latest.boardId, updatedAtMillis: 200 },
  ]);
  const read = async () => {
    const { items } = await callWhiteboard(server.address, owner, listFolder, {
      folderId,
      pageSize: 10,
    });

    return items.map(({ item }) => item.case === 'board' && item.value.boardId);
  };
  const tied = [first.boardId, second.boardId].sort();
  expect(await read()).toEqual([latest.boardId, ...tied]);
  await callWhiteboard(server.address, owner, manageBoard, {
    commandId: commandId('rename'),
    boardId: first.boardId,
    expectedEntryVersion: first.entryVersion,
    operation: { case: 'title', value: '最后一章' },
  });
  await server.restart();
  expect(await read()).toEqual([latest.boardId, second.boardId, first.boardId]);
});

test('keeps project labels and tags with the correct work across global and scoped pages', async () => {
  const hostRef = { hostId: 'local', projectId: 'catalog-test', label: '作品集' };
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('scoped'),
    hostRef,
    title: 'A',
    purposeNames: ['设计'],
  });
  const projectId = page?.entry?.projectId;
  assert.ok(projectId);
  await callWhiteboard(server.address, owner, createFolder, {
    folderId,
    projectId,
    name: '嵌套',
  });
  const board = await addBoard('C', folderId);
  const unassigned = await addBoard('B');
  const request = { pageSize: 1, order: BoardSortOrder.TITLE };
  const first = await callWhiteboard(server.address, owner, listWorks, request);
  expect(first.items).toMatchObject([
    {
      item: {
        case: 'htmlPage',
        value: { projectId, projectName: hostRef.label, purposes: [{ name: '设计' }] },
      },
    },
  ]);
  assert.ok(first.nextCursor);
  const second = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    cursor: first.nextCursor,
  });
  expect(second.items).toMatchObject([
    { item: { case: 'board', value: { boardId: unassigned.boardId, purposes: [] } } },
  ]);
  assert.ok(second.nextCursor);
  const third = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    cursor: second.nextCursor,
  });
  expect(third.items).toMatchObject([
    {
      item: {
        case: 'board',
        value: { boardId: board.boardId, projectId, projectName: hostRef.label, folderId },
      },
    },
  ]);
  const scoped = await callWhiteboard(server.address, owner, listWorks, {
    ...request,
    projectId,
    pageSize: 2,
  });
  expect(scoped.items).toEqual([...first.items, ...third.items]);
});

test('searches only selected work kinds without changing literal or Unicode case matching', async () => {
  const title = '验收-12.3_甲 ÉCLAIR';
  const board = await addBoard(title);
  const page = await addPage(title);
  await addPage(title, outsider);
  await addPage('验收-12.3乙甲');
  for (const query of ['验收-12.3_甲', '甲 éclair']) {
    const read = (kind: CatalogWorkKind) =>
      callWhiteboard(server.address, owner, listWorks, {
        query,
        pageSize: 10,
        kinds: [kind],
      });
    expect((await read(CatalogWorkKind.HTML_PAGE)).items).toMatchObject([
      { item: { case: 'htmlPage', value: { pageId: page.pageId } } },
    ]);
    expect((await read(CatalogWorkKind.WHITEBOARD)).items).toMatchObject([
      { item: { case: 'board', value: { boardId: board.boardId } } },
    ]);
    expect((await read(CatalogWorkKind.WORKBOOK)).items).toEqual([]);
  }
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

test('matches all, any and untagged works across project folders and work kinds', async () => {
  const hostRef = { hostId: 'local', projectId: 'tagged-ppt', label: 'CodexWorkbench' };
  const prototype = '设计原型';
  const review = '待评审';
  const previous = '上一轮评审';
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('ppt-page'),
    title: 'PPT · 翻页交互原型',
    source: '<!doctype html><p>PPT</p>',
    hostRef,
    purposeNames: [prototype, review],
  });
  const pageId = page?.entry?.pageId;
  const { project, purposes } = await callWhiteboard(server.address, owner, resolveProject, {
    hostRef,
  });
  const projectId = project?.projectId;
  const prototypeId = purposes.find(({ name }) => name === prototype)?.purposeId;
  const reviewId = purposes.find(({ name }) => name === review)?.purposeId;
  assert.ok(pageId && projectId && prototypeId && reviewId);

  await callWhiteboard(server.address, owner, createFolder, {
    projectId,
    folderId,
    name: 'Studio 2',
  });
  await callWhiteboard(server.address, owner, createFolder, {
    parentFolderId: folderId,
    folderId: childId,
    name: '设计',
  });
  const { receipt } = await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('ppt-sketch'),
    title: 'PPT · 页面设计',
    projectId,
    folderId: childId,
    purposeNames: [prototype],
  });
  assert.equal(receipt?.outcome.case, 'created');
  const boardId = receipt.outcome.value.boardId;

  const { receipt: untagged } = await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('ppt-previous'),
    title: '上一轮设计记录',
    projectId,
    purposeNames: [previous],
  });
  assert.equal(untagged?.outcome.case, 'created');
  const previousTag = untagged.outcome.value.purposes[0];
  assert.ok(previousTag);
  await callWhiteboard(server.address, owner, managePurpose, {
    action: CatalogPurposeAction.RETIRE,
    expectedVersion: previousTag.version,
    commandId: commandId('retire-previous-tag'),
    projectId,
    purposeId: previousTag.purposeId,
  });
  await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('unrelated-tagged'),
    title: '另一个原型',
    projectId,
    purposeNames: [prototype],
  });
  await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('ops-ppt'),
    title: 'PPT · 页面设计',
    hostRef: { ...hostRef, projectId: 'tagged-ppt-ops', label: '运营' },
    purposeNames: [prototype, review],
  });

  const scoped = { projectId, query: 'PPT', order: BoardSortOrder.TITLE, pageSize: 10 };
  type ListRequest = MessageInitShape<typeof listWorks.input>;
  const read = (input: ListRequest) =>
    callWhiteboard(server.address, owner, listWorks, { ...scoped, ...input });
  const selected = [prototypeId, reviewId];
  const any = { ids: selected, match: CatalogTagMatch.ANY };
  const all = { ids: selected, match: CatalogTagMatch.ALL };
  const noTags = { untaggedOnly: true };
  const pptItems = [
    { item: { case: 'htmlPage', value: { pageId, projectId } } },
    { item: { case: 'board', value: { boardId, projectId, folderId: childId } } },
  ];
  expect(
    (await read({ tagFilter: { ids: [prototypeId], match: CatalogTagMatch.ALL } })).items,
  ).toMatchObject(pptItems);
  expect(
    (await read({ tagFilter: { ...all, ids: [...selected, prototypeId] } })).items,
  ).toMatchObject([pptItems[0]]);
  expect((await read({ tagFilter: any })).items).toMatchObject(pptItems);
  expect(
    (
      await read({
        tagFilter: { ids: [reviewId], match: CatalogTagMatch.ALL },
        kinds: [CatalogWorkKind.WHITEBOARD],
      })
    ).items,
  ).toEqual([]);
  expect((await read({ tagFilter: noTags })).items).toEqual([]);
  expect((await read({ query: '', tagFilter: noTags })).items).toMatchObject([
    { item: { case: 'board', value: { boardId: untagged.outcome.value.boardId } } },
  ]);
  expect(
    (
      await read({
        query: '',
        tagFilter: { ids: [previousTag.purposeId], match: CatalogTagMatch.ANY },
      })
    ).items,
  ).toEqual([]);
  expect(
    (await callWhiteboard(server.address, outsider, listWorks, { ...scoped, tagFilter: any }))
      .items,
  ).toEqual([]);

  const first = await read({ purposeIds: selected, pageSize: 1 });
  expect(first.items).toMatchObject([pptItems[0]]);
  assert.ok(first.nextCursor);
  const legacyFilter = new TextEncoder().encode(
    JSON.stringify({ projectId, purposeIds: selected.toSorted() }),
  );
  const legacyFingerprint = await crypto.subtle.digest('SHA-256', legacyFilter);
  expect(first.nextCursor).toContain(Buffer.from(legacyFingerprint).toString('hex'));
  const next = await read({
    tagFilter: { ...any, ids: [reviewId, prototypeId, reviewId] },
    cursor: first.nextCursor,
    pageSize: 1,
  });
  expect(next.items).toMatchObject([pptItems[1]]);
  expect(next.nextCursor).toBeUndefined();

  const invalid: ListRequest[] = [
    { tagFilter: any, projectId: undefined },
    { tagFilter: noTags, projectId: undefined },
    { tagFilter: any, purposeIds: selected },
    { tagFilter: {} },
    { tagFilter: { match: CatalogTagMatch.ALL } },
    { tagFilter: { ids: [' '], match: CatalogTagMatch.ANY } },
    { tagFilter: { ids: selected } },
    { tagFilter: { ...any, ...noTags } },
    { tagFilter: all, cursor: first.nextCursor },
    { tagFilter: { ...any, ids: [prototypeId] }, cursor: first.nextCursor },
    { tagFilter: noTags, cursor: first.nextCursor },
  ];

  for (const request of invalid) {
    const response = await sendWhiteboardRequest(server.address, owner, listWorks, {
      ...scoped,
      ...request,
    });
    expect(response.status, JSON.stringify(request)).toBe(400);
  }
});

test('filters a single folder or its subtree before pagination and binds the cursor to both', async () => {
  await callWhiteboard(server.address, owner, createFolder, { folderId, name: '资料' });
  await callWhiteboard(server.address, owner, createFolder, {
    folderId: childId,
    parentFolderId: folderId,
    name: '收款',
  });
  const leafId = 'receipts';
  await callWhiteboard(server.address, owner, createFolder, {
    folderId: leafId,
    parentFolderId: childId,
    name: '尾款',
  });
  await addBoard('A 交付');
  const direct = await addBoard('C 交付', folderId);
  await addPage('B 其他', owner, childId);
  const nested = await addPage('B 交付', owner, leafId);
  const sameLevel = { folderId, query: '交付', pageSize: 1, order: BoardSortOrder.TITLE };
  const tree = { ...sameLevel, includeDescendants: true };
  const read = (input: MessageInitShape<typeof listWorks.input>) =>
    callWhiteboard(server.address, owner, listWorks, input);
  const board = { item: { case: 'board', value: { boardId: direct.boardId } } };
  const html = { item: { case: 'htmlPage', value: { pageId: nested.pageId } } };
  const single = await read(sameLevel);
  expect(single.items).toMatchObject([board]);
  expect(single.nextCursor).toBeUndefined();
  const first = await read(tree);
  expect(first.items).toMatchObject([html]);
  assert.ok(first.nextCursor);
  const next = await read({ ...tree, cursor: first.nextCursor });
  expect(next.items).toMatchObject([board]);
  expect(next.nextCursor).toBeUndefined();
  expect((await read({ ...tree, offset: 1 })).items).toMatchObject([board]);
  expect((await read({ ...tree, unassignedOnly: true, pageSize: 10 })).items).toMatchObject([
    html,
    board,
  ]);
  expect((await read({ ...tree, kinds: [CatalogWorkKind.WHITEBOARD] })).items).toMatchObject([
    board,
  ]);
  expect((await read({ ...tree, pinnedOnly: true })).items).toEqual([]);
  expect((await read({ ...tree, folderId: 'missing-folder' })).items).toEqual([]);
  expect((await callWhiteboard(server.address, outsider, listWorks, tree)).items).toEqual([]);
  for (const input of [
    { ...tree, folderId: '' },
    { ...tree, folderId: '../' },
    { ...tree, folderId: undefined },
    { ...sameLevel, cursor: first.nextCursor },
    { ...tree, folderId: childId, cursor: first.nextCursor },
  ]) {
    const response = await sendWhiteboardRequest(server.address, owner, listWorks, input);
    expect(response.status).toBe(400);
  }
});

test('finds scoped works in nested folders and binds pagination to the selected filters', async () => {
  const hostRef = { hostId: 'local', projectId: 'merchant', label: '商户端' };
  const first = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('first'),
    hostRef,
    title: '结算页',
    purposeNames: ['设计原型'],
  });
  const projectId = first.page?.entry?.projectId;
  const purposeId = first.page?.entry?.purposes[0]?.purposeId;
  assert.ok(projectId && purposeId);
  await callWhiteboard(server.address, owner, createFolder, {
    folderId,
    projectId,
    name: '记录',
  });
  await callWhiteboard(server.address, owner, createFolder, {
    folderId: childId,
    parentFolderId: folderId,
    name: '第一轮',
  });
  const { receipt } = await callWhiteboard(server.address, owner, createBoard, {
    commandId: commandId('nested'),
    projectId,
    folderId: childId,
    title: '结算页',
    purposeNames: ['设计原型', '需求梳理'],
  });
  assert.equal(receipt?.outcome.case, 'created');
  const ownBoardId = receipt.outcome.value.boardId;
  const unassigned = await addPage('结算页');
  await addPage('结算页', outsider);
  const other = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('another'),
    hostRef: { ...hostRef, projectId: 'other' },
    title: '结算页',
  });
  assert.ok(other.page?.entry?.projectId);

  const scoped = {
    query: '结算页',
    pageSize: 1,
    projectId,
    purposeIds: [purposeId],
    order: BoardSortOrder.TITLE,
  };
  const a = await callWhiteboard(server.address, owner, listWorks, scoped);
  assert.ok(a.nextCursor);
  expect(a.items).toMatchObject([
    { item: { case: 'board', value: { boardId: ownBoardId, projectId, folderId: childId } } },
  ]);
  const b = await callWhiteboard(server.address, owner, listWorks, {
    ...scoped,
    cursor: a.nextCursor,
  });
  expect(b.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: first.page?.entry?.pageId, projectId } } },
  ]);
  expect(b.nextCursor).toBeUndefined();

  const tagged = {
    projectId,
    folderId,
    pageSize: 10,
    query: '结算页',
    tagFilter: { ids: [purposeId], match: CatalogTagMatch.ALL },
  };
  const subtree = { ...tagged, includeDescendants: true };
  expect((await callWhiteboard(server.address, owner, listWorks, tagged)).items).toEqual([]);
  expect((await callWhiteboard(server.address, owner, listWorks, subtree)).items).toMatchObject([
    { item: { case: 'board', value: { boardId: ownBoardId, folderId: childId } } },
  ]);
  const wrongProject = await callWhiteboard(server.address, owner, listWorks, {
    folderId,
    projectId: other.page.entry.projectId,
    pageSize: 10,
    includeDescendants: true,
  });
  expect(wrongProject.items).toEqual([]);
  expect(
    (
      await callWhiteboard(server.address, owner, listWorks, {
        folderId,
        unassignedOnly: true,
        pageSize: 10,
        includeDescendants: true,
      })
    ).items,
  ).toEqual([]);

  for (const mismatch of [
    { projectId: other.page.entry.projectId },
    { purposeIds: [] },
    { kinds: [CatalogWorkKind.WHITEBOARD] },
  ]) {
    const res = await sendWhiteboardRequest(server.address, owner, listWorks, {
      ...scoped,
      ...mismatch,
      cursor: a.nextCursor,
    });
    expect(res.status).toBe(400);
  }
  const global = await callWhiteboard(server.address, owner, listWorks, {
    query: '结算页',
    pageSize: 10,
  });
  expect(global.items).toHaveLength(4);
  const legacy = await callWhiteboard(server.address, owner, listWorks, {
    unassignedOnly: true,
    query: '结算页',
    pageSize: 10,
  });
  expect(legacy.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: unassigned.pageId } } },
  ]);
  const foreign = await callWhiteboard(server.address, outsider, listWorks, {
    projectId,
    pageSize: 10,
  });
  expect(foreign.items).toHaveLength(0);

  const directory = await callWhiteboard(server.address, owner, listFolder, {
    folderId: childId,
    projectId,
    includeHtmlPages: true,
    pageSize: 10,
  });
  expect(directory.path[0]).toMatchObject({ projectId, folderId: projectId });
  expect(directory.items).toMatchObject([
    { item: { case: 'board', value: { projectId, boardId: ownBoardId, folderId: childId } } },
  ]);
  const wrongRoot = await sendWhiteboardRequest(server.address, owner, listFolder, {
    folderId: childId,
    projectId: other.page.entry.projectId,
    pageSize: 10,
  });
  expect(wrongRoot.status).toBe(403);
});

test('projects list, tag and restore workbook entries while legacy requests retain their work types', async () => {
  const hostRef = { hostId: 'local', projectId: 'protocol-workbooks', label: '协议项目' };
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: commandId('protocol-home'),
    title: '协议说明',
    source: '<p>协议说明</p>',
    hostRef,
    purposeNames: ['联调'],
  });
  const { project, purposes } = await callWhiteboard(server.address, owner, resolveProject, {
    hostRef,
  });
  const projectId = project?.projectId;
  const tagId = purposes[0]?.purposeId;
  const pageId = page?.entry?.pageId;
  assert.ok(projectId && tagId && pageId);
  installLegacyWorkTagConstraints(server.databasePath);
  await server.restart();
  expect(
    (
      await callWhiteboard(server.address, owner, listWorkTags, {
        projectId,
        workKind: CatalogWorkKind.HTML_PAGE,
        workId: pageId,
        pageSize: 20,
      })
    ).tags,
  ).toMatchObject([{ purposeId: tagId }]);
  await callWhiteboard(server.address, owner, createFolder, {
    projectId,
    folderId,
    name: '工作簿',
  });
  const { createWorkbook, manageWorkbook } = WorkbookService.method;
  const { workbook } = await callWhiteboard(server.address, owner, createWorkbook, {
    commandId: commandId('protocol-workbook'),
    title: '通讯协议手册',
    projectId,
    folderId,
  });
  assert.ok(workbook);
  const { workbookId } = workbook;
  await callWhiteboard(server.address, owner, managePurpose, {
    action: CatalogPurposeAction.ATTACH,
    commandId: commandId('tag-workbook'),
    projectId,
    purposeId: tagId,
    workId: workbookId,
    workKind: CatalogWorkKind.WORKBOOK,
  });
  const read = { projectId, pageSize: 20, query: '通讯协议' };
  expect((await callWhiteboard(server.address, owner, listWorks, read)).items).toEqual([]);
  const scope = {
    ...read,
    includeWorkbooks: true,
    includeWorkbookPreviews: true,
    tagFilter: { ids: [tagId], match: CatalogTagMatch.ALL },
  };
  expect((await callWhiteboard(server.address, owner, listWorks, scope)).items).toMatchObject([
    {
      item: {
        case: 'workbook',
        value: { workbookId, projectId, folderId, preview: { sheetName: '工作表 1' } },
      },
    },
  ]);
  expect(
    (
      await callWhiteboard(server.address, owner, listFolder, {
        folderId,
        pageSize: 20,
        includeWorkbooks: true,
      })
    ).items,
  ).toMatchObject([
    { item: { case: 'workbook', value: { workbookId, purposes: [{ purposeId: tagId }] } } },
  ]);
  expect(
    (
      await callWhiteboard(server.address, owner, listWorkTags, {
        projectId,
        workId: workbookId,
        workKind: CatalogWorkKind.WORKBOOK,
        pageSize: 20,
      })
    ).tags,
  ).toMatchObject([{ purposeId: tagId }]);
  expect(
    (
      await callWhiteboard(server.address, outsider, listWorks, {
        ...read,
        projectId: undefined,
        includeWorkbooks: true,
      })
    ).items,
  ).toEqual([]);
  const trashed = await callWhiteboard(server.address, owner, manageWorkbook, {
    commandId: commandId('trash-workbook'),
    workbookId,
    expectedEntryVersion: workbook.entryVersion,
    operation: { case: 'lifecycle', value: WorkbookLifecycleAction.TRASH },
  });
  assert.ok(trashed.workbook);
  expect((await callWhiteboard(server.address, owner, listWorks, scope)).items).toEqual([]);
  expect(
    (await callWhiteboard(server.address, owner, listWorks, { ...scope, trashed: true })).items,
  ).toMatchObject([
    { item: { case: 'workbook', value: { workbookId } }, trashedAtMillis: expect.any(BigInt) },
  ]);
  await callWhiteboard(server.address, owner, manageWorkbook, {
    commandId: commandId('restore-workbook'),
    workbookId,
    expectedEntryVersion: trashed.workbook.entryVersion,
    operation: { case: 'lifecycle', value: WorkbookLifecycleAction.RESTORE },
  });
  expect((await callWhiteboard(server.address, owner, listWorks, scope)).items).toMatchObject([
    { item: { case: 'workbook', value: { workbookId, projectId, folderId } } },
  ]);
});

test('paginates workbooks, HTML pages and whiteboards through the same sorted catalogue', async () => {
  await callWhiteboard(server.address, owner, WorkbookService.method.createWorkbook, {
    commandId: commandId('sorted-workbook'),
    title: '文档 A',
  });
  await addPage('文档 B');
  await addBoard('文档 C');

  const query = { pageSize: 1, query: '文档', order: BoardSortOrder.TITLE, includeWorkbooks: true };
  const first = await callWhiteboard(server.address, owner, listWorks, query);
  expect(first.items.map(({ item }) => item.case)).toEqual(['workbook']);
  expect(first.nextCursor).toBeDefined();
  const second = await callWhiteboard(server.address, owner, listWorks, {
    ...query,
    cursor: first.nextCursor,
  });
  expect(second.items.map(({ item }) => item.case)).toEqual(['htmlPage']);
  expect(second.nextCursor).toBeDefined();
  const third = await callWhiteboard(server.address, owner, listWorks, {
    ...query,
    cursor: second.nextCursor,
  });
  expect(third.items.map(({ item }) => item.case)).toEqual(['board']);
  expect(third.nextCursor).toBeUndefined();
  const legacy = await callWhiteboard(server.address, owner, listWorks, {
    ...query,
    includeWorkbooks: false,
  });
  expect(legacy.items.map(({ item }) => item.case)).toEqual(['htmlPage']);
});

test('lists compact saved workbook card content in folders and search, including older databases', async () => {
  const { createWorkbook, updateWorkbook } = WorkbookService.method;
  await callWhiteboard(server.address, owner, createFolder, { folderId, name: '账本' });
  const { workbook } = await callWhiteboard(server.address, owner, createWorkbook, {
    commandId: commandId('preview-create'),
    title: '采购账本',
    folderId,
    sheets: [
      {
        name: '第一张表',
        columnNames: ['摘要', '数量', '备注', '计算', '第五列'],
        rows: [
          {
            values: [
              { value: { case: 'text', value: '项目、设备' } },
              { value: { case: 'number', value: 0 } },
              { value: { case: 'boolean', value: false } },
              { formula: '=2+3' },
            ],
          },
          {
            values: [{ value: { case: 'text', value: '长'.repeat(100) } }, { formula: '=1>2' }],
          },
          { values: [] },
          { values: [{ value: { case: 'text', value: '第四行不进入预览' } }] },
        ],
      },
      { name: '第二张表', columnNames: ['隐藏数据'] },
    ],
  });
  assert.ok(workbook);
  const { workbookId, revision } = workbook;
  const [sheet] = workbook.sheets;
  assert.ok(sheet);
  const folder = { folderId, pageSize: 10, includeWorkbooks: true, includeWorkbookPreviews: true };
  const search = {
    pageSize: 10,
    query: '采购',
    includeWorkbooks: true,
    includeWorkbookPreviews: true,
  };
  const initial = {
    sheetName: '第一张表',
    columns: ['摘要', '数量', '备注', '计算'],
    rows: [
      { values: ['项目、设备', '0', 'false', '5'] },
      { values: ['长'.repeat(32) + '…', 'false', '', ''] },
      { values: ['', '', '', ''] },
    ],
  };
  const row = (preview: typeof initial) => ({
    item: { case: 'workbook', value: { workbookId, preview } },
  });
  expect((await callWhiteboard(server.address, owner, listFolder, folder)).items).toMatchObject([
    row(initial),
  ]);
  expect((await callWhiteboard(server.address, owner, listWorks, search)).items).toMatchObject([
    row(initial),
  ]);
  expect((await callWhiteboard(server.address, outsider, listWorks, search)).items).toEqual([]);
  const without = await callWhiteboard(server.address, owner, listWorks, {
    ...search,
    includeWorkbookPreviews: false,
  });
  expect(without.items[0]?.item.value).not.toHaveProperty('preview');

  removeWorkbookCardPreviewTable(server.databasePath);
  await server.restart();
  expect((await callWhiteboard(server.address, owner, listFolder, folder)).items).toMatchObject([
    row(initial),
  ]);
  await callWhiteboard(server.address, owner, updateWorkbook, {
    workbookId,
    expectedRevision: revision,
    commandId: commandId('preview-update'),
    operation: {
      case: 'applyBatch',
      value: {
        edits: [
          {
            sheetId: sheet.sheetId,
            operation: {
              case: 'writeRange',
              value: {
                address: 'A2',
                rows: [{ values: [{ value: { case: 'text', value: '更新后的摘要' } }] }],
              },
            },
          },
        ],
      },
    },
  });
  const latest = {
    ...initial,
    rows: [{ values: ['更新后的摘要', '0', 'false', '5'] }, ...initial.rows.slice(1)],
  };
  expect((await callWhiteboard(server.address, owner, listWorks, search)).items).toMatchObject([
    row(latest),
  ]);
});
