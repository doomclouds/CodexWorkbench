import assert from 'node:assert/strict';
import {
  BoardCatalogService,
  BoardLifecycleAction,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import {
  DocumentLifecycleAction,
  DocumentService,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { expect, test } from 'vitest';
import {
  WorkbookLifecycleAction,
  WorkbookService,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { callWhiteboard, sendWhiteboardRequest } from '../support/whiteboard-client.js';
import {
  emulateFolderBatchesBeforeOrigins,
  emulateFolderPurgeReceiptsWithoutDeleteSignature,
  emulateFolderPurgeBeforeWorkOrigins,
  changeFolderPurgeMembers,
  setFolderBatchTimes,
  setFolderPurgeReceiptFailure,
} from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const catalog = BoardCatalogService.method;
const html = HtmlPageService.method;
const actor = 'folder-owner';
const source = '<main>Folder lifecycle</main>';

async function createProject(projectId = 'merchant', label = 'Merchant') {
  const { page } = await callWhiteboard(server.address, actor, html.createHtmlPage, {
    commandId: `create-project-work-${projectId}-${label}`,
    title: 'Project root work',
    source,
    hostRef: { hostId: 'codex', projectId, label },
  });
  assert.ok(page?.entry?.projectId);
  return page.entry.projectId;
}

function createFolder(folderId: string, parentFolderId?: string, name = folderId) {
  return callWhiteboard(server.address, actor, catalog.createFolder, {
    folderId,
    parentFolderId,
    name,
  });
}

async function createBoard(commandId: string, folderId: string) {
  const { receipt } = await callWhiteboard(server.address, actor, catalog.createBoard, {
    commandId,
    folderId,
    title: commandId,
  });
  assert.equal(receipt?.outcome.case, 'created');
  return receipt.outcome.value;
}

async function createPage(commandId: string, folderId: string) {
  const { page } = await callWhiteboard(server.address, actor, html.createHtmlPage, {
    commandId,
    folderId,
    title: commandId,
    source,
  });
  assert.ok(page?.entry);
  return page.entry;
}

async function previewFolder(folderId: string) {
  const { preview } = await callWhiteboard(server.address, actor, catalog.previewFolderDelete, {
    folderId,
  });
  assert.ok(preview);
  return preview;
}

async function deleteFolder(folderId: string, recursive: boolean) {
  const { version } = await previewFolder(folderId);
  const command = {
    folderId,
    recursive,
    commandId: `delete-${folderId}`,
    expectedVersion: version,
  };
  const { batch } = await callWhiteboard(server.address, actor, catalog.deleteFolder, command);
  assert.ok(batch);
  return { command, batch };
}

function restoreFolder(batchId: string, commandId = `restore-${batchId}`) {
  return callWhiteboard(server.address, actor, catalog.restoreFolder, { batchId, commandId });
}

async function previewFolderPurge(batchId: string) {
  const { preview } = await callWhiteboard(server.address, actor, catalog.previewFolderPurge, {
    batchId,
  });
  assert.ok(preview);
  return preview;
}

async function purgeFolder(batchId: string) {
  const { version } = await previewFolderPurge(batchId);
  return callWhiteboard(server.address, actor, catalog.purgeFolder, {
    batchId,
    expectedVersion: version,
    commandId: `purge-${batchId}`,
  });
}

async function listFolder(folderId: string) {
  const { items, path } = await callWhiteboard(server.address, actor, catalog.listFolder, {
    folderId,
    includeHtmlPages: true,
    includeWorkbooks: true,
    includeDocuments: true,
    pageSize: 20,
  });

  return { items: items.map(({ item }) => item), path: path.map((folder) => folder.folderId) };
}

test('工作簿随文件夹提升、恢复和回收，永久删除仅影响该批作品', async () => {
  const projectId = await createProject();
  const folderId = 'protocol-handbook';
  await createFolder(folderId, projectId);
  const methods = WorkbookService.method;
  const { workbook } = await callWhiteboard(server.address, actor, methods.createWorkbook, {
    commandId: 'create-protocol-workbook',
    title: 'Protocol',
    projectId,
    folderId,
  });
  assert.ok(workbook);
  const target = { workbookId: workbook.workbookId };
  const load = () => callWhiteboard(server.address, actor, methods.getWorkbook, target);
  expect((await previewFolder(folderId)).direct?.workbooks).toBe(1);
  const lifted = await deleteFolder(folderId, false);
  expect((await load()).workbook?.folderId).toBe(projectId);
  await restoreFolder(lifted.batch.batchId);
  expect((await load()).workbook?.folderId).toBe(folderId);

  const { version } = await previewFolder(folderId);
  const { batch } = await callWhiteboard(server.address, actor, catalog.deleteFolder, {
    folderId,
    recursive: true,
    expectedVersion: version,
    commandId: 'recycle-protocol-workbook',
  });
  assert.ok(batch);
  expect(batch.counts?.workbooks).toBe(1);
  expect((await previewFolderPurge(batch.batchId)).counts?.workbooks).toBe(1);
  expect((await purgeFolder(batch.batchId)).receipt?.counts?.workbooks).toBe(1);
  expect(
    (await sendWhiteboardRequest(server.address, actor, methods.getWorkbook, target)).status,
  ).toBe(404);
});

async function trashIds(projectId: string) {
  const { items } = await callWhiteboard(server.address, actor, catalog.listWorks, {
    projectId,
    trashed: true,
    pageSize: 20,
  });

  return items
    .flatMap(({ item }) => {
      switch (item.case) {
        case 'board':
          return [item.value.boardId];
        case 'htmlPage':
          return [item.value.pageId];
        case 'workbook':
          return [item.value.workbookId];
        case 'document':
          return [item.value.documentId];
        case undefined:
          return [];
      }
    })
    .sort((left, right) => left.localeCompare(right));
}

test('a refreshed, mixed subtree round-trips without restoring either kind of earlier trash', async () => {
  const projectId = await createProject();
  await createFolder('tree', projectId);
  await createFolder('child', 'tree');
  const board = await createBoard('active-board', 'tree');
  const page = await createPage('active-page', 'child');
  assert.ok(page.entryVersion !== undefined);
  const original = await callWhiteboard(server.address, actor, html.getHtmlPage, {
    pageId: page.pageId,
  });
  assert.ok(original.page?.revision !== undefined);
  const oldBoard = await createBoard('individual-board', 'child');
  const oldPage = await createPage('individual-page', 'tree');
  const stale = await previewFolder('tree');

  const { receipt } = await callWhiteboard(server.address, actor, catalog.manageBoard, {
    boardId: oldBoard.boardId,
    expectedEntryVersion: oldBoard.entryVersion,
    commandId: 'trash-one-board',
    operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
  });
  assert.equal(receipt?.outcome.case, 'changed');
  const { entry } = await callWhiteboard(server.address, actor, html.manageHtmlPage, {
    pageId: oldPage.pageId,
    expectedEntryVersion: oldPage.entryVersion,
    commandId: 'trash-one-page',
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
  });
  assert.ok(entry);

  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.deleteFolder, {
        commandId: 'stale-delete',
        folderId: 'tree',
        recursive: true,
        expectedVersion: stale.version,
      })
    ).status,
  ).toBe(409);

  const fresh = await previewFolder('tree');
  expect(fresh.direct).toMatchObject({ folders: 1, boards: 1, htmlPages: 0 });
  expect(fresh.recursive).toMatchObject({ folders: 1, boards: 1, htmlPages: 1 });
  const { command, batch } = await deleteFolder('tree', true);
  expect(batch.counts).toEqual(fresh.recursive);
  expect(await trashIds(projectId)).toEqual([oldBoard.boardId, oldPage.pageId].sort());
  expect((await listFolder(projectId)).items).not.toContainEqual(
    expect.objectContaining({
      case: 'folder',
      value: expect.objectContaining({ folderId: 'tree' }),
    }),
  );
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, html.manageHtmlPage, {
        pageId: oldPage.pageId,
        expectedEntryVersion: entry.entryVersion,
        commandId: 'restore-individual-page-before-parent',
        operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.RESTORE },
      })
    ).status,
  ).toBe(409);

  await server.restart();
  expect(
    (await callWhiteboard(server.address, actor, catalog.deleteFolder, command)).batch,
  ).toEqual(batch);
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.deleteFolder, {
        ...command,
        recursive: false,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
        projectId,
        pageSize: 20,
      })
    ).batches,
  ).toEqual([batch]);

  const restoration = await restoreFolder(batch.batchId);
  expect(restoration.folder?.folderId).toBe('tree');
  expect(await restoreFolder(batch.batchId)).toEqual(restoration);
  expect((await listFolder('tree')).items).toContainEqual(
    expect.objectContaining({
      case: 'board',
      value: expect.objectContaining({ boardId: board.boardId, projectId, folderId: 'tree' }),
    }),
  );
  expect((await listFolder('child')).path).toEqual([projectId, 'tree', 'child']);
  expect((await listFolder('child')).items).toMatchObject([
    {
      case: 'htmlPage',
      value: {
        pageId: page.pageId,
        projectId,
        folderId: 'child',
        headRevision: original.page.revision,
        entryVersion: page.entryVersion + 2n,
      },
    },
  ]);
  const read = await callWhiteboard(server.address, actor, html.getHtmlPage, {
    pageId: page.pageId,
  });
  expect(read.page).toMatchObject({ source, revision: original.page.revision });
  expect(await trashIds(projectId)).toEqual([oldBoard.boardId, oldPage.pageId].sort());
});

test('dissolving a folder lifts its direct children and a blocked undo rolls back every work move', async () => {
  const projectId = await createProject();
  await createFolder('layer', projectId);
  await createFolder('child', 'layer', 'Duplicate name');
  await createFolder('sibling', projectId, 'Duplicate name');
  const board = await createBoard('direct-board', 'layer');
  const page = await createPage('direct-page', 'layer');
  const nested = await createPage('nested-page', 'child');
  const blocked = await previewFolder('layer');
  expect(blocked.conflicts).toEqual(['Duplicate name']);
  expect(blocked.parentFolderId).toBe(projectId);
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.deleteFolder, {
        folderId: 'layer',
        commandId: 'conflicted-dissolve',
        expectedVersion: blocked.version,
        recursive: false,
      })
    ).status,
  ).toBe(409);
  expect((await listFolder('child')).path).toEqual([projectId, 'layer', 'child']);
  await callWhiteboard(server.address, actor, catalog.renameFolder, {
    folderId: 'sibling',
    name: 'Sibling',
  });

  const { batch } = await deleteFolder('layer', false);
  expect(batch.counts).toMatchObject({ folders: 1, boards: 1, htmlPages: 1 });
  const root = await listFolder(projectId);
  expect(root.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        case: 'folder',
        value: expect.objectContaining({ folderId: 'child' }),
      }),
      expect.objectContaining({
        case: 'board',
        value: expect.objectContaining({ boardId: board.boardId, folderId: projectId, projectId }),
      }),
      expect.objectContaining({
        case: 'htmlPage',
        value: expect.objectContaining({ pageId: page.pageId, folderId: projectId, projectId }),
      }),
    ]),
  );
  expect((await listFolder('child')).items).toMatchObject([
    { case: 'htmlPage', value: { pageId: nested.pageId, folderId: 'child' } },
  ]);
  const secondDeletion = await deleteFolder('child', true);
  const afterSecondDeletion = await listFolder(projectId);
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
        batchId: batch.batchId,
        commandId: `restore-${batch.batchId}`,
      })
    ).status,
  ).toBe(409);
  expect(await listFolder(projectId)).toEqual(afterSecondDeletion);

  await restoreFolder(secondDeletion.batch.batchId);
  await callWhiteboard(server.address, actor, catalog.moveBoardToFolder, {
    boardId: board.boardId,
    folderId: 'sibling',
  });
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
        batchId: batch.batchId,
        commandId: `restore-${batch.batchId}`,
      })
    ).status,
  ).toBe(409);
  expect((await listFolder('sibling')).items).toMatchObject([
    { case: 'board', value: { boardId: board.boardId, folderId: 'sibling' } },
  ]);
  await callWhiteboard(server.address, actor, catalog.moveBoardToFolder, {
    boardId: board.boardId,
    folderId: projectId,
  });

  await createFolder('other-layer', projectId, 'layer');
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
        batchId: batch.batchId,
        commandId: `restore-${batch.batchId}`,
      })
    ).status,
  ).toBe(409);
  await callWhiteboard(server.address, actor, catalog.renameFolder, {
    folderId: 'other-layer',
    name: 'Other layer',
  });
  expect((await restoreFolder(batch.batchId)).folder?.folderId).toBe('layer');
  expect((await listFolder('child')).path).toEqual([projectId, 'layer', 'child']);
  expect((await listFolder('layer')).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        case: 'board',
        value: expect.objectContaining({ boardId: board.boardId, folderId: 'layer' }),
      }),
      expect.objectContaining({
        case: 'htmlPage',
        value: expect.objectContaining({ pageId: page.pageId, folderId: 'layer' }),
      }),
    ]),
  );
});

test('protects project roots and requires the original parent before restoring a nested batch', async () => {
  const projectId = await createProject();
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.previewFolderDelete, {
        folderId: projectId,
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.deleteFolder, {
        folderId: projectId,
        commandId: 'delete-project',
        expectedVersion: 'invalid',
        recursive: true,
      })
    ).status,
  ).toBe(403);
  await createFolder('parent', projectId);
  await createFolder('child', 'parent');
  const removedChild = await deleteFolder('child', true);
  const removedParent = await deleteFolder('parent', true);
  const restoreChild = { batchId: removedChild.batch.batchId, commandId: 'restore-child' };
  expect(
    (await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, restoreChild))
      .status,
  ).toBe(409);
  expect(
    (await sendWhiteboardRequest(server.address, 'outside', catalog.restoreFolder, restoreChild))
      .status,
  ).toBe(404);
  await restoreFolder(removedParent.batch.batchId);
  expect((await listFolder('parent')).items).toEqual([]);
  await restoreFolder(restoreChild.batchId, restoreChild.commandId);
  expect((await listFolder('child')).path).toEqual([projectId, 'parent', 'child']);
});

test('restores the same folder ID when same-name siblings already existed or a child was lifted', async () => {
  const projectId = await createProject();
  await createFolder('same-as-project', undefined, 'Merchant');
  await createFolder('same-as-sibling', projectId, 'Duplicate');
  await createFolder('other-sibling', projectId, 'Duplicate');
  await createFolder('first-of-two', projectId, 'Both removed');
  await createFolder('second-of-two', projectId, 'Both removed');
  await createFolder('same-as-child', projectId, 'Parent and child');
  await createFolder('lifted-child', 'same-as-child', 'Parent and child');

  const root = (await deleteFolder('same-as-project', true)).batch;
  const sibling = (await deleteFolder('same-as-sibling', true)).batch;
  const firstOfTwo = (await deleteFolder('first-of-two', true)).batch;
  const secondOfTwo = (await deleteFolder('second-of-two', true)).batch;
  const dissolved = (await deleteFolder('same-as-child', false)).batch;
  expect((await listFolder('lifted-child')).path).toEqual([projectId, 'lifted-child']);

  expect((await restoreFolder(root.batchId)).folder?.folderId).toBe('same-as-project');
  expect((await restoreFolder(sibling.batchId)).folder?.folderId).toBe('same-as-sibling');
  expect((await restoreFolder(firstOfTwo.batchId)).folder?.folderId).toBe('first-of-two');
  expect((await restoreFolder(secondOfTwo.batchId)).folder?.folderId).toBe('second-of-two');
  expect((await restoreFolder(dissolved.batchId)).folder?.folderId).toBe('same-as-child');
  expect((await listFolder('lifted-child')).path).toEqual([
    projectId,
    'same-as-child',
    'lifted-child',
  ]);
});

test('dissolve leaves earlier individual trash in place and restores after both works are purged', async () => {
  const projectId = await createProject();
  await createFolder('only-trashed-works', projectId);
  const board = await createBoard('earlier-board', 'only-trashed-works');
  const page = await createPage('earlier-page', 'only-trashed-works');
  const { receipt } = await callWhiteboard(server.address, actor, catalog.manageBoard, {
    boardId: board.boardId,
    expectedEntryVersion: board.entryVersion,
    commandId: 'trash-earlier-board',
    operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
  });
  assert.ok(receipt?.outcome.case === 'changed');
  const { entry } = await callWhiteboard(server.address, actor, html.manageHtmlPage, {
    pageId: page.pageId,
    expectedEntryVersion: page.entryVersion,
    commandId: 'trash-earlier-page',
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
  });
  assert.ok(entry);

  const { batch } = await deleteFolder('only-trashed-works', false);
  expect(batch.counts).toMatchObject({ folders: 0, boards: 0, htmlPages: 0 });
  const trash = await callWhiteboard(server.address, actor, catalog.listWorks, {
    projectId,
    trashed: true,
    pageSize: 20,
  });
  expect(trash.items.map(({ item }) => item)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        case: 'board',
        value: expect.objectContaining({ boardId: board.boardId, folderId: 'only-trashed-works' }),
      }),
      expect.objectContaining({
        case: 'htmlPage',
        value: expect.objectContaining({ pageId: page.pageId, folderId: 'only-trashed-works' }),
      }),
    ]),
  );

  const purgedBoard = await callWhiteboard(server.address, actor, catalog.purgeBoards, {
    commandId: 'purge-earlier-board',
    targets: [{ boardId: board.boardId, expectedEntryVersion: receipt.outcome.value.entryVersion }],
  });
  expect(purgedBoard.receipt?.outcome).toMatchObject({
    case: 'purged',
    value: { items: [{ outcome: { case: 'deleted', value: true } }] },
  });
  await callWhiteboard(server.address, actor, html.manageHtmlPage, {
    pageId: page.pageId,
    expectedEntryVersion: entry.entryVersion,
    commandId: 'purge-earlier-page',
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.PURGE },
  });
  expect((await restoreFolder(batch.batchId)).folder?.folderId).toBe('only-trashed-works');
  expect((await listFolder('only-trashed-works')).items).toEqual([]);
});

test('continues from a restored batch and uses batch IDs to page through equal timestamps', async () => {
  const projectId = await createProject();
  for (const id of ['a', 'b', 'c']) {
    await createFolder(id, projectId);
    await deleteFolder(id, true);
  }
  setFolderBatchTimes(server.databasePath, actor, {
    'delete-a': 9800,
    'delete-b': 9800,
    'delete-c': 9900,
  });

  const input = { projectId, pageSize: 1 };
  const page = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, input);
  expect(page.batches.map((batch) => batch.batchId)).toEqual(['delete-c']);
  expect(page.nextOffset).toBe(1);
  assert.ok(page.nextCursor);

  const offsetPage = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    ...input,
    offset: page.nextOffset,
  });
  expect(offsetPage.batches.map((batch) => batch.batchId)).toEqual(['delete-a']);
  expect(offsetPage.nextOffset).toBe(2);

  const cursor = page.nextCursor;
  for (const [requestActor, request] of [
    ['other-actor', { ...input, cursor }],
    [actor, { pageSize: 1, cursor }],
    [actor, { ...input, cursor, offset: 0 }],
    [actor, { ...input, cursor: 'malformed' }],
  ] as const) {
    expect(
      (
        await sendWhiteboardRequest(
          server.address,
          requestActor,
          catalog.listDeletedFolders,
          request,
        )
      ).status,
    ).toBe(400);
  }

  await restoreFolder('delete-c');
  const next = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    ...input,
    cursor,
  });
  expect(next.batches.map((batch) => batch.batchId)).toEqual(['delete-a']);
  assert.ok(next.nextCursor);
  const last = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    ...input,
    cursor: next.nextCursor,
  });
  expect(last.batches.map((batch) => batch.batchId)).toEqual(['delete-b']);
  expect(last.nextCursor).toBeUndefined();
});

test('keeps deletion-time origins when projects and parent directories are renamed', async () => {
  const first = await createProject('merchant', 'Merchant');
  const second = await createProject('design', 'Design');
  await createFolder('review', first, 'Review');
  await createFolder('first-drafts', 'review', 'Drafts');
  await createFolder('second-drafts', second, 'Drafts');
  const firstBatch = (await deleteFolder('first-drafts', true)).batch;
  const secondBatch = (await deleteFolder('second-drafts', true)).batch;
  expect(await createProject('merchant', 'Renamed project')).toBe(first);
  await callWhiteboard(server.address, actor, catalog.renameFolder, {
    folderId: 'review',
    name: 'Renamed parent',
  });
  await server.restart();

  const { batches } = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    pageSize: 20,
  });
  expect(batches).toEqual(expect.arrayContaining([firstBatch, secondBatch]));
  expect(batches.find((batch) => batch.batchId === firstBatch.batchId)).toMatchObject({
    originalProjectId: first,
    originalProjectName: 'Merchant',
    originalPath: [
      { folderId: first, name: 'Merchant' },
      { folderId: 'review', name: 'Review' },
      { folderId: 'first-drafts', name: 'Drafts' },
    ],
  });
  expect(batches.find((batch) => batch.batchId === secondBatch.batchId)).toMatchObject({
    originalProjectId: second,
    originalProjectName: 'Design',
    originalPath: [
      { folderId: second, name: 'Design' },
      { folderId: 'second-drafts', name: 'Drafts' },
    ],
  });
  await restoreFolder(secondBatch.batchId);
  expect((await listFolder('second-drafts')).path).toEqual([second, 'second-drafts']);
  expect(
    (
      await callWhiteboard(server.address, actor, catalog.listDeletedFolders, { pageSize: 20 })
    ).batches.map((batch) => batch.batchId),
  ).toEqual([firstBatch.batchId]);
});

test('lists legacy batches with their recorded identities and no invented original path', async () => {
  const projectId = await createProject();
  await createFolder('removed', projectId);
  const { batch } = await deleteFolder('removed', true);
  emulateFolderBatchesBeforeOrigins(server.databasePath);
  await server.restart();

  const { batches } = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    projectId,
    pageSize: 20,
  });
  expect(batches).toMatchObject([
    {
      batchId: batch.batchId,
      folder: { folderId: 'removed', name: 'removed' },
      parentFolderId: projectId,
      originalProjectId: projectId,
      originalPath: [],
    },
  ]);
  expect(batches[0]?.originalProjectName).toBeUndefined();
  expect((await restoreFolder(batch.batchId)).folder?.folderId).toBe('removed');
});

test('ListFolder distinguishes the caller’s recycled folder from an unavailable identifier', async () => {
  const projectId = await createProject();
  await createFolder('recycled', projectId);
  const { batch } = await deleteFolder('recycled', true);
  const input = { folderId: 'recycled', pageSize: 20 };

  for (const [requestActor, request, status] of [
    [actor, { ...input, projectId }, 404],
    [actor, input, 404],
    [actor, { ...input, projectId: 'wrong-project' }, 403],
    ['other-actor', input, 403],
    [actor, { ...input, folderId: 'never-existed' }, 403],
  ] as const) {
    expect(
      (await sendWhiteboardRequest(server.address, requestActor, catalog.listFolder, request))
        .status,
    ).toBe(status);
  }
  await restoreFolder(batch.batchId);
  expect((await listFolder('recycled')).path).toEqual([projectId, 'recycled']);
});

test('recursive purge keeps independent works and allows them and an independent folder to be restored', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('nested', 'parent');
  await createFolder('independent', 'nested');
  const independent = (await deleteFolder('independent', true)).batch;
  const originalBoard = await createBoard('independent-board', 'nested');
  const originalHtml = await createPage('independent-html', 'nested');
  const boardTrash = await callWhiteboard(server.address, actor, catalog.manageBoard, {
    commandId: 'trash-independent-board',
    boardId: originalBoard.boardId,
    expectedEntryVersion: originalBoard.entryVersion,
    operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
  });
  assert.equal(boardTrash.receipt?.outcome.case, 'changed');
  const htmlTrash = await callWhiteboard(server.address, actor, html.manageHtmlPage, {
    commandId: 'trash-independent-html',
    pageId: originalHtml.pageId,
    expectedEntryVersion: originalHtml.entryVersion,
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
  });
  assert.ok(htmlTrash.entry);

  await createBoard('purged-board', 'parent');
  await createPage('purged-html', 'nested');
  const { batch } = await deleteFolder('parent', true);
  const expectedCounts = { folders: 1, boards: 1, htmlPages: 1 };
  const preview = await previewFolderPurge(batch.batchId);
  expect(preview.counts).toMatchObject(expectedCounts);
  expect(preview.works).toMatchObject([
    { title: 'purged-board', kind: CatalogWorkKind.WHITEBOARD, folderPath: [] },
    { title: 'purged-html', kind: CatalogWorkKind.HTML_PAGE, folderPath: ['nested'] },
  ]);
  expect((await purgeFolder(batch.batchId)).receipt?.counts).toMatchObject(expectedCounts);
  expect(await trashIds(projectId)).toEqual([originalBoard.boardId, originalHtml.pageId].sort());

  const { batches } = await callWhiteboard(server.address, actor, catalog.listDeletedFolders, {
    projectId,
    pageSize: 20,
  });
  expect(batches).toEqual([independent]);
  await restoreFolder(independent.batchId);
  expect((await listFolder('independent')).path).toEqual([projectId, 'independent']);

  const boardRestore = await callWhiteboard(server.address, actor, catalog.manageBoard, {
    commandId: 'restore-independent-board',
    boardId: originalBoard.boardId,
    expectedEntryVersion: boardTrash.receipt.outcome.value.entryVersion,
    operation: { case: 'lifecycle', value: BoardLifecycleAction.RESTORE },
  });
  expect(boardRestore.receipt?.outcome.case).toBe('changed');
  const htmlRestore = await callWhiteboard(server.address, actor, html.manageHtmlPage, {
    commandId: 'restore-independent-html',
    pageId: originalHtml.pageId,
    expectedEntryVersion: htmlTrash.entry.entryVersion,
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.RESTORE },
  });
  expect(htmlRestore.entry?.folderId).toBe(projectId);
  expect((await listFolder(projectId)).items).toContainEqual(
    expect.objectContaining({
      case: 'board',
      value: expect.objectContaining({ boardId: originalBoard.boardId, folderId: projectId }),
    }),
  );
});

test('moved and restored members invalidate confirmation and a failed receipt rolls all purges back', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('nested', 'parent');
  const movedBoard = await createBoard('moved-board', 'parent');
  const movedPage = await createPage('moved-html', 'parent');
  const restored = await createPage('restored-html', 'nested');
  await createBoard('purged-board', 'parent');
  await createPage('purged-html', 'nested');
  const { batch, command: earlierDelete } = await deleteFolder('parent', true);
  const previous = await previewFolderPurge(batch.batchId);
  expect(previous.counts).toMatchObject({ folders: 1, boards: 2, htmlPages: 3 });
  changeFolderPurgeMembers(
    server.databasePath,
    { boardId: movedBoard.boardId, pageId: movedPage.pageId, folderId: 'nested' },
    {
      pageId: restored.pageId,
      folderId: projectId,
    },
  );
  const stale = {
    batchId: batch.batchId,
    commandId: 'purge-parent',
    expectedVersion: previous.version,
  };
  expect(
    (await sendWhiteboardRequest(server.address, actor, catalog.purgeFolder, stale)).status,
  ).toBe(409);
  const current = await previewFolderPurge(batch.batchId);
  expect(current.counts).toMatchObject({ folders: 1, boards: 1, htmlPages: 1 });
  expect(current.works).toMatchObject([
    { title: 'purged-board', kind: CatalogWorkKind.WHITEBOARD, folderPath: [] },
    { title: 'purged-html', kind: CatalogWorkKind.HTML_PAGE, folderPath: ['nested'] },
  ]);
  const command = { ...stale, expectedVersion: current.version };
  setFolderPurgeReceiptFailure(server.databasePath, true);
  expect(
    (await sendWhiteboardRequest(server.address, actor, catalog.purgeFolder, command)).status,
  ).toBe(500);
  expect(await previewFolderPurge(batch.batchId)).toEqual(current);
  expect(await trashIds(projectId)).toEqual([]);

  setFolderPurgeReceiptFailure(server.databasePath, false);
  const committed = await callWhiteboard(server.address, actor, catalog.purgeFolder, command);
  expect(committed.receipt?.counts).toEqual(current.counts);
  await server.restart();
  expect(await callWhiteboard(server.address, actor, catalog.purgeFolder, command)).toEqual(
    committed,
  );
  expect(await trashIds(projectId)).toEqual([movedBoard.boardId, movedPage.pageId].sort());
  const restoredPage = await callWhiteboard(server.address, actor, html.getHtmlPage, {
    pageId: restored.pageId,
  });
  expect(restoredPage.page).toMatchObject({ entry: { folderId: projectId }, source });
  const replayed = await callWhiteboard(server.address, actor, catalog.deleteFolder, earlierDelete);
  expect(replayed).toMatchObject({ purgedBatchId: batch.batchId });
  expect(replayed.batch).toBeUndefined();
  for (const parameters of [
    { recursive: false },
    { folderId: 'nested' },
    { expectedVersion: 'different-version' },
    { commandId: command.commandId },
  ]) {
    const conflicting = await sendWhiteboardRequest(server.address, actor, catalog.deleteFolder, {
      ...earlierDelete,
      ...parameters,
    });
    expect(conflicting.status).toBe(409);
  }
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
        batchId: batch.batchId,
        commandId: 'restore-purged-parent',
      })
    ).status,
  ).toBe(404);
});

test('purges legacy recursive members without stored work origins', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('nested', 'parent');
  await createBoard('legacy-board', 'parent');
  await createPage('legacy-html', 'nested');
  const { batch } = await deleteFolder('parent', true);
  const previous = await previewFolderPurge(batch.batchId);

  emulateFolderPurgeBeforeWorkOrigins(server.databasePath);
  await server.restart();
  expect(await previewFolderPurge(batch.batchId)).toEqual(previous);
  expect((await purgeFolder(batch.batchId)).receipt?.counts).toMatchObject({
    folders: 1,
    boards: 1,
    htmlPages: 1,
  });
});

test('upgrades old purge receipts without guessing the original delete request', async () => {
  await createFolder('earlier');
  const { batch, command } = await deleteFolder('earlier', false);
  const preview = await previewFolderPurge(batch.batchId);
  const purge = {
    batchId: batch.batchId,
    commandId: `purge-${batch.batchId}`,
    expectedVersion: preview.version,
  };
  const committed = await callWhiteboard(server.address, actor, catalog.purgeFolder, purge);

  emulateFolderPurgeReceiptsWithoutDeleteSignature(server.databasePath);
  await server.restart();

  expect(await callWhiteboard(server.address, actor, catalog.purgeFolder, purge)).toEqual(
    committed,
  );
  const unverifiable = await sendWhiteboardRequest(
    server.address,
    actor,
    catalog.deleteFolder,
    command,
  );
  expect(unverifiable.status).toBe(409);

  await createFolder('later');
  const later = await deleteFolder('later', false);
  await purgeFolder(later.batch.batchId);
  const replayed = await callWhiteboard(server.address, actor, catalog.deleteFolder, later.command);
  expect(replayed).toMatchObject({ purgedBatchId: later.batch.batchId });
  expect(replayed.batch).toBeUndefined();
});

test('a purged dissolved parent preserves the recorded lifts of a separately dissolved child', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('child', 'parent');
  await createFolder('nested', 'child');
  const board = await createBoard('lifted-board', 'child');
  const page = await createPage('lifted-html', 'child');
  const child = (await deleteFolder('child', false)).batch;
  const parent = (await deleteFolder('parent', false)).batch;
  const expectedCounts = { folders: 0, boards: 0, htmlPages: 0 };
  expect((await previewFolderPurge(parent.batchId)).counts).toMatchObject(expectedCounts);
  expect((await purgeFolder(parent.batchId)).receipt?.counts).toMatchObject(expectedCounts);
  expect((await listFolder('nested')).path).toEqual([projectId, 'nested']);

  await restoreFolder(child.batchId);
  expect((await listFolder('nested')).path).toEqual([projectId, 'child', 'nested']);
  expect((await listFolder('child')).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        case: 'board',
        value: expect.objectContaining({ boardId: board.boardId }),
      }),
      expect.objectContaining({
        case: 'htmlPage',
        value: expect.objectContaining({ pageId: page.pageId }),
      }),
    ]),
  );
});

test('a purged parent does not reinterpret a user move as that parent lifting a member', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('child', 'parent');
  const board = await createBoard('moved-board', 'child');
  const child = (await deleteFolder('child', false)).batch;
  await callWhiteboard(server.address, actor, catalog.moveBoardToFolder, {
    boardId: board.boardId,
    folderId: projectId,
  });
  const parent = (await deleteFolder('parent', false)).batch;
  await purgeFolder(parent.batchId);
  expect(
    (
      await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
        batchId: child.batchId,
        commandId: 'restore-child',
      })
    ).status,
  ).toBe(409);
  expect((await listFolder(projectId)).items).toContainEqual(
    expect.objectContaining({
      case: 'board',
      value: expect.objectContaining({ boardId: board.boardId }),
    }),
  );
});

test.each([
  ['folder', false],
  ['folder', true],
  ['board', false],
  ['board', true],
  ['htmlPage', false],
  ['htmlPage', true],
  ['workbook', false],
  ['workbook', true],
  ['document', false],
  ['document', true],
] as const)(
  'restores a dissolved folder after its lifted %s independently returns from a purged parent (recursive: %s)',
  async (kind, recursive) => {
    const projectId = await createProject();
    await createFolder('parent', projectId);
    await createFolder('leaf', 'parent');
    const createMember = {
      folder: createFolder,
      board: createBoard,
      htmlPage: createPage,
      document: (id: string, folderId: string) =>
        callWhiteboard(server.address, actor, DocumentService.method.createDocument, {
          commandId: id,
          title: id,
          folderId,
        }),
      workbook: (id: string, folderId: string) =>
        callWhiteboard(server.address, actor, WorkbookService.method.createWorkbook, {
          commandId: id,
          title: id,
          folderId,
        }),
    }[kind];
    await createMember('lifted', 'leaf');

    const leaf = (await deleteFolder('leaf', false)).batch;
    const { items } = await listFolder('parent');
    const lifted = items.find((item) => item.case === kind);
    assert.ok(lifted?.case);
    const expectedMember = expect.objectContaining({
      case: kind,
      value: expect.objectContaining(itemIdentity(lifted)),
    });
    const restoreLifted = await recycleLiftedMember(lifted);
    const parent = (await deleteFolder('parent', recursive)).batch;
    await purgeFolder(parent.batchId);

    await restoreLifted();
    expect((await listFolder(projectId)).items).toContainEqual(expectedMember);

    await restoreFolder(leaf.batchId);
    expect((await listFolder('leaf')).items).toContainEqual(expectedMember);
  },
);

type FolderListing = Awaited<ReturnType<typeof listFolder>>;
type ListedFolderItem = Exclude<FolderListing['items'][number], { case: undefined }>;

function itemIdentity(item: ListedFolderItem) {
  switch (item.case) {
    case 'folder':
      return { folderId: item.value.folderId };
    case 'board':
      return { boardId: item.value.boardId };
    case 'htmlPage':
      return { pageId: item.value.pageId };
    case 'workbook':
      return { workbookId: item.value.workbookId };
    case 'document':
      return { documentId: item.value.documentId };
  }
}

async function recycleLiftedMember(lifted: ListedFolderItem) {
  switch (lifted.case) {
    case 'folder': {
      const { batch } = await deleteFolder(lifted.value.folderId, true);
      return () => restoreFolder(batch.batchId);
    }
    case 'board': {
      const { boardId, entryVersion } = lifted.value;
      const { receipt } = await callWhiteboard(server.address, actor, catalog.manageBoard, {
        boardId,
        expectedEntryVersion: entryVersion,
        commandId: 'trash-lifted-board',
        operation: { case: 'lifecycle', value: BoardLifecycleAction.TRASH },
      });
      assert.equal(receipt?.outcome.case, 'changed');
      const restoreVersion = receipt.outcome.value.entryVersion;
      return async () => {
        const result = await callWhiteboard(server.address, actor, catalog.manageBoard, {
          boardId,
          expectedEntryVersion: restoreVersion,
          commandId: 'restore-lifted-board',
          operation: { case: 'lifecycle', value: BoardLifecycleAction.RESTORE },
        });
        expect(result.receipt?.outcome.case).toBe('changed');
      };
    }
    case 'workbook': {
      const { workbookId, entryVersion } = lifted.value;
      const { manageWorkbook } = WorkbookService.method;
      const { workbook } = await callWhiteboard(server.address, actor, manageWorkbook, {
        workbookId,
        expectedEntryVersion: entryVersion,
        commandId: 'trash-lifted-workbook',
        operation: { case: 'lifecycle', value: WorkbookLifecycleAction.TRASH },
      });
      assert.ok(workbook);
      return () =>
        callWhiteboard(server.address, actor, manageWorkbook, {
          workbookId,
          expectedEntryVersion: workbook.entryVersion,
          commandId: 'restore-lifted-workbook',
          operation: { case: 'lifecycle', value: WorkbookLifecycleAction.RESTORE },
        });
    }
    case 'document': {
      const { documentId, entryVersion } = lifted.value;
      const { manageDocument } = DocumentService.method;
      const { entry } = await callWhiteboard(server.address, actor, manageDocument, {
        documentId,
        expectedEntryVersion: entryVersion,
        commandId: 'trash-lifted-document',
        operation: { case: 'lifecycle', value: DocumentLifecycleAction.TRASH },
      });
      assert.ok(entry);
      return () =>
        callWhiteboard(server.address, actor, manageDocument, {
          documentId,
          expectedEntryVersion: entry.entryVersion,
          commandId: 'restore-lifted-document',
          operation: { case: 'lifecycle', value: DocumentLifecycleAction.RESTORE },
        });
    }
    case 'htmlPage': {
      const { pageId, entryVersion } = lifted.value;
      const { entry } = await callWhiteboard(server.address, actor, html.manageHtmlPage, {
        pageId,
        expectedEntryVersion: entryVersion,
        commandId: 'trash-lifted-page',
        operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
      });
      assert.ok(entry);
      return () =>
        callWhiteboard(server.address, actor, html.manageHtmlPage, {
          pageId,
          expectedEntryVersion: entry.entryVersion,
          commandId: 'restore-lifted-page',
          operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.RESTORE },
        });
    }
  }
}

test('an independent restore from a different purged folder does not undo a manual move', async () => {
  const projectId = await createProject();
  await createFolder('parent', projectId);
  await createFolder('leaf', 'parent');
  await createFolder('different', projectId);
  const board = await createBoard('lifted', 'leaf');
  const leaf = (await deleteFolder('leaf', false)).batch;
  await callWhiteboard(server.address, actor, catalog.moveBoardToFolder, {
    boardId: board.boardId,
    folderId: 'different',
  });

  const lifted = (await listFolder('different')).items.find((item) => item.case === 'board');
  assert.ok(lifted);
  const restoreLifted = await recycleLiftedMember(lifted);
  const different = (await deleteFolder('different', true)).batch;
  await purgeFolder(different.batchId);
  await restoreLifted();
  const parent = (await deleteFolder('parent', false)).batch;
  await purgeFolder(parent.batchId);

  const restore = await sendWhiteboardRequest(server.address, actor, catalog.restoreFolder, {
    batchId: leaf.batchId,
    commandId: 'restore-after-manual-move',
  });
  expect(restore.status).toBe(409);
  expect((await listFolder(projectId)).items).toContainEqual(
    expect.objectContaining({
      case: 'board',
      value: expect.objectContaining({ boardId: board.boardId, folderId: projectId }),
    }),
  );
});

test('rejects missing work operations and unspecified lifecycle actions before lookup', async () => {
  const target = { commandId: 'invalid-action', expectedEntryVersion: 1n };
  const lifecycle = 'lifecycle' as const;
  for (const unspecified of [false, true]) {
    const page = await sendWhiteboardRequest(server.address, actor, html.manageHtmlPage, {
      ...target,
      pageId: 'missing-page',
      operation: unspecified
        ? { case: lifecycle, value: HtmlPageLifecycleAction.UNSPECIFIED }
        : undefined,
    });
    const book = await sendWhiteboardRequest(
      server.address,
      actor,
      WorkbookService.method.manageWorkbook,
      {
        ...target,
        workbookId: 'missing-book',
        operation: unspecified
          ? { case: lifecycle, value: WorkbookLifecycleAction.UNSPECIFIED }
          : undefined,
      },
    );
    const doc = await sendWhiteboardRequest(
      server.address,
      actor,
      DocumentService.method.manageDocument,
      {
        ...target,
        documentId: 'missing-document',
        operation: unspecified
          ? { case: lifecycle, value: DocumentLifecycleAction.UNSPECIFIED }
          : undefined,
      },
    );
    expect([page.status, book.status, doc.status]).toEqual([400, 400, 400]);
  }
});
