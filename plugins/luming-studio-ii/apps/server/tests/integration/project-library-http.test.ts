import assert from 'node:assert/strict';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  CatalogPurposeAction,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { expect, test } from 'vitest';
import { boardPlacementFailure, rejectCatalogBoardMoves } from '../support/catalog-database.js';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const service = BoardCatalogService.method;
const hostRef = { hostId: 'local', projectId: 'merchant-id', label: '商户端' };
const owner = 'library-owner';
const server = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  if (id === 'guest') {
    return { id: owner, guestScope: 'lan' };
  }
  if (id === 'agent') {
    return { id: owner, kind: 'agent', creationAuthorId: owner };
  }

  return typeof id === 'string' ? { id } : undefined;
});

const ordinaryFolder = 'previous-board-folder';

function createOrdinaryFolder() {
  return callWhiteboard(server.address, owner, service.createFolder, {
    folderId: ordinaryFolder,
    name: '已有作品',
  });
}

async function createOrdinaryBoard(commandId: string) {
  const { receipt } = await callWhiteboard(server.address, owner, service.createBoard, {
    commandId,
    title: commandId,
    folderId: ordinaryFolder,
  });
  assert.ok(receipt?.outcome.case === 'created');

  return receipt.outcome.value;
}

function contents(folderId?: string) {
  return callWhiteboard(server.address, owner, service.listFolder, { folderId, pageSize: 20 });
}

function resolveHost() {
  return callWhiteboard(server.address, owner, service.resolveProject, { hostRef });
}

test('binds an existing ordinary-folder board to the host and keeps same-target retries stable', async () => {
  await createOrdinaryFolder();
  const first = await createOrdinaryBoard('first-existing-board');
  const second = await createOrdinaryBoard('second-existing-board');
  expect((await resolveHost()).project).toBeUndefined();
  const move = service.moveBoardToFolder;
  const request = { boardId: first.boardId, hostRef };
  const placed = await callWhiteboard(server.address, owner, move, request);
  const { projectId } = placed;
  assert.ok(projectId);
  expect(placed).toMatchObject({ boardId: first.boardId, folderId: projectId });
  const list = () => callWhiteboard(server.address, owner, service.listBoards, { pageSize: 20 });
  const oldCursor = (await list()).catalogCursor;
  expect(await callWhiteboard(server.address, owner, move, request)).toEqual(placed);
  const changedHost = { ...hostRef, label: '变更后的宿主名称', path: '/moved/merchant' };
  expect(
    await callWhiteboard(server.address, owner, move, { ...request, hostRef: changedHost }),
  ).toEqual(placed);
  expect((await list()).catalogCursor).toBe(oldCursor);

  const folderId = 'bound-subfolder';
  await callWhiteboard(server.address, owner, service.createFolder, {
    projectId,
    folderId,
    name: '归档',
  });
  expect(
    await callWhiteboard(server.address, owner, move, {
      boardId: second.boardId,
      hostRef,
      folderId,
    }),
  ).toMatchObject({ boardId: second.boardId, folderId, projectId });
  expect((await resolveHost()).project).toMatchObject({ projectId, hostRef });
  const { projects } = await callWhiteboard(server.address, owner, service.listProjects, {
    pageSize: 20,
  });
  expect(projects).toHaveLength(1);

  const { items } = await callWhiteboard(server.address, owner, service.listWorks, {
    projectId,
    pageSize: 20,
  });
  expect(items).toHaveLength(2);

  const boardIds = items.flatMap(({ item }) => (item.case === 'board' ? [item.value.boardId] : []));
  expect(boardIds.toSorted()).toEqual([first.boardId, second.boardId].toSorted());
  expect((await contents(ordinaryFolder)).items).toEqual([]);
});

test('does not bind a host or disturb an existing board when the target is invalid', async () => {
  await createOrdinaryFolder();
  const { boardId } = await createOrdinaryBoard('invalid-destination-board');
  const request = { boardId, hostRef };
  const attempts = [
    { input: { ...request, projectId: ordinaryFolder }, status: 400 },
    { input: { ...request, folderId: 'missing-folder' }, status: 404 },
    { input: { ...request, folderId: ordinaryFolder }, status: 409 },
    { input: { ...request, hostRef: { ...hostRef, projectId: ' ' } }, status: 400 },
  ];

  for (const { input, status } of attempts) {
    const response = await sendWhiteboardRequest(
      server.address,
      owner,
      service.moveBoardToFolder,
      input,
    );
    expect(response.status).toBe(status);
    expect((await resolveHost()).project).toBeUndefined();
  }
  expect((await contents()).items).toMatchObject([
    { item: { case: 'folder', value: { folderId: ordinaryFolder } } },
  ]);
  expect((await contents(ordinaryFolder)).items).toMatchObject([
    { item: { case: 'board', value: { boardId } } },
  ]);
});

test('rolls back the new project and its folder when SQLite rejects the board placement', async () => {
  await createOrdinaryFolder();
  const { boardId } = await createOrdinaryBoard('failed-move-board');
  const rootBefore = await contents();
  const previous = await contents(ordinaryFolder);
  rejectCatalogBoardMoves(server.databasePath);

  const response = await sendWhiteboardRequest(server.address, owner, service.moveBoardToFolder, {
    boardId,
    hostRef,
  });
  expect(response.status).toBe(500);
  expect(server.errors).toMatchObject([{ message: boardPlacementFailure }]);
  expect((await resolveHost()).project).toBeUndefined();
  expect(await contents()).toEqual(rootBefore);
  expect(await contents(ordinaryFolder)).toEqual(previous);
});

test('scopes mixed work searches by the bound project and a shared purpose', async () => {
  const resolve = () => callWhiteboard(server.address, owner, service.resolveProject, { hostRef });
  expect((await resolve()).project).toBeUndefined();
  const prototype = '设计原型';
  const { receipt } = await callWhiteboard(server.address, 'agent', service.createBoard, {
    commandId: 'first-board',
    title: '结算页草图',
    hostRef,
    purposeNames: [prototype, '需求梳理'],
  });
  assert.equal(receipt?.outcome.case, 'created');
  const { project, purposes } = await resolve();
  assert.ok(project);
  const purposeId = purposes.find((item) => item.name === prototype)?.purposeId;
  assert.ok(purposeId);
  const { page } = await callWhiteboard(
    server.address,
    owner,
    HtmlPageService.method.createHtmlPage,
    {
      commandId: 'first-page',
      title: '结算页',
      source: '<p>结算</p>',
      hostRef,
      purposeNames: [prototype],
    },
  );
  assert.equal(page?.entry?.projectId, project.projectId);
  await callWhiteboard(server.address, owner, HtmlPageService.method.createHtmlPage, {
    commandId: 'other-page',
    title: '结算页',
    source: '<p>运营</p>',
    hostRef: { ...hostRef, projectId: 'ops-id', label: '运营端' },
    purposeNames: [prototype],
  });
  const find = () =>
    callWhiteboard(server.address, owner, service.listWorks, {
      projectId: project.projectId,
      purposeIds: [purposeId],
      query: '结算页',
      pageSize: 20,
    });
  const works = await find();
  expect(
    works.items
      .map(({ item }) => item.case)
      .toSorted((left, right) => String(left).localeCompare(String(right))),
  ).toEqual(['board', 'htmlPage']);

  for (const { item } of works.items) {
    expect(item.value?.projectId).toBe(project.projectId);
    expect(item.value?.purposes.map((it) => it.name)).toContain(prototype);
  }
  const subset = await callWhiteboard(server.address, owner, service.listWorks, {
    projectId: project.projectId,
    kinds: [CatalogWorkKind.WHITEBOARD],
    pageSize: 20,
  });
  expect(subset.items).toHaveLength(1);
  const target = { projectId: project.projectId, purposeId };
  const preview = await callWhiteboard(server.address, owner, service.managePurpose, {
    ...target,
    action: CatalogPurposeAction.PREVIEW_RETIRE,
  });
  expect(preview.affectedWorks).toBe(2);
  assert.ok(preview.purpose);
  await callWhiteboard(server.address, owner, service.managePurpose, {
    ...target,
    action: CatalogPurposeAction.RETIRE,
    expectedVersion: preview.purpose.version,
    commandId: 'stop-purpose',
  });
  const visible = await callWhiteboard(server.address, owner, service.listWorks, {
    projectId: project.projectId,
    pageSize: 20,
  });
  expect(visible.items).toHaveLength(2);
  expect(
    visible.items
      .find(({ item }) => item.case === 'board')
      ?.item.value?.purposes.map((it) => it.name),
  ).toEqual(['需求梳理']);
  expect(
    (await callWhiteboard(server.address, 'outsider', service.listProjects, { pageSize: 20 }))
      .projects,
  ).toHaveLength(0);
});

test('commits the first work, project and purpose together and replays the saved placement', async () => {
  const html = HtmlPageService.method.createHtmlPage;
  const board = service.createBoard;
  const purposeName = '交互走查';
  const firstBoard = {
    commandId: 'atomic-board',
    title: '交互白板',
    hostRef,
    purposeNames: [purposeName],
  };
  const otherHost = { ...hostRef, projectId: 'operations-id' };
  const firstPage = {
    commandId: 'atomic-page',
    title: '交互 HTML',
    source: '<p>page</p>',
    hostRef,
    purposeNames: [purposeName],
  };

  const firstWrites = await Promise.all([
    sendWhiteboardRequest(server.address, owner, board, { ...firstBoard, purposeNames: [''] }),
    sendWhiteboardRequest(server.address, owner, html, {
      ...firstPage,
      hostRef: otherHost,
      purposeNames: [''],
    }),
  ]);
  expect(firstWrites.map(({ status }) => status)).toEqual([400, 400]);
  const afterFailure = await callWhiteboard(server.address, owner, service.listProjects, {});
  expect(afterFailure.projects).toEqual([]);

  const savedBoard = await callWhiteboard(server.address, owner, board, firstBoard);
  assert.equal(savedBoard.receipt?.outcome.case, 'created');
  const { project, purposes } = await callWhiteboard(
    server.address,
    owner,
    service.resolveProject,
    { hostRef },
  );
  assert.ok(project);
  expect(savedBoard.receipt.outcome.value).toMatchObject({
    projectId: project.projectId,
    purposes,
  });

  const nextWrites = await Promise.all([
    callWhiteboard(server.address, owner, html, firstPage),
    callWhiteboard(server.address, owner, html, firstPage),
  ]);
  assert.ok(nextWrites[0]?.page?.entry);
  expect(nextWrites[1]).toEqual(nextWrites[0]);
  const resolved = await callWhiteboard(server.address, owner, service.resolveProject, { hostRef });
  expect(nextWrites[0].page.entry).toMatchObject({
    projectId: project.projectId,
    purposes: resolved.purposes,
  });
  expect(resolved.purposes).toHaveLength(1);

  const [parallelBoard, parallelPage] = await Promise.all([
    callWhiteboard(server.address, owner, board, {
      ...firstBoard,
      hostRef: otherHost,
      commandId: 'parallel-board',
    }),
    callWhiteboard(server.address, owner, html, {
      ...firstPage,
      hostRef: otherHost,
      commandId: 'parallel-page',
    }),
  ]);
  assert.equal(parallelBoard.receipt?.outcome.case, 'created');
  const parallelProjectId = parallelBoard.receipt.outcome.value.projectId;
  assert.ok(parallelProjectId);
  expect(parallelPage.page?.entry?.projectId).toBe(parallelProjectId);

  await server.restart();
  expect(await callWhiteboard(server.address, owner, board, firstBoard)).toEqual(savedBoard);
  expect(await callWhiteboard(server.address, owner, html, firstPage)).toEqual(nextWrites[0]);
  const list = await callWhiteboard(server.address, owner, service.listWorks, {
    projectId: project.projectId,
    pageSize: 20,
  });
  expect(
    list.items
      .map(({ item }) => item.case)
      .toSorted((left, right) => String(left).localeCompare(String(right))),
  ).toEqual(['board', 'htmlPage']);
});

test('explicitly synchronizes an existing host binding before writing by Studio ID', async () => {
  const { resolveProject, syncProject, listWorks, listFolder, createBoard } = service;
  const initial = { ...hostRef, path: '/original/merchant' };
  const synced = { ...hostRef, label: '商户系统', path: '/moved/merchant' };
  expect(
    (await sendWhiteboardRequest(server.address, owner, syncProject, { hostRef: initial })).status,
  ).toBe(404);
  expect(
    (await callWhiteboard(server.address, owner, resolveProject, { hostRef: initial })).project,
  ).toBeUndefined();
  const { receipt } = await callWhiteboard(server.address, owner, createBoard, {
    hostRef: initial,
    title: '最初验收',
    commandId: 'initial-project-work',
  });
  assert.equal(receipt?.outcome.case, 'created');
  const { projectId } = receipt.outcome.value;
  assert.ok(projectId);
  const lookup = { pageSize: 10, projectId };
  const cursor = async () =>
    (await callWhiteboard(server.address, owner, listWorks, lookup)).catalogCursor;
  const priorCursor = await cursor();
  expect(
    await callWhiteboard(server.address, owner, resolveProject, { hostRef: synced }),
  ).toMatchObject({
    hostMetadataChanged: true,
    project: { projectId, name: initial.label, hostRef: initial },
  });
  expect(
    (await callWhiteboard(server.address, owner, resolveProject, { projectId })).project?.name,
  ).toBe(initial.label);
  expect(await cursor()).toBe(priorCursor);

  const request = { hostRef: synced };
  expect((await sendWhiteboardRequest(server.address, 'guest', syncProject, request)).status).toBe(
    403,
  );
  expect(
    (await sendWhiteboardRequest(server.address, 'another-owner', syncProject, request)).status,
  ).toBe(404);
  const changed = await callWhiteboard(server.address, owner, syncProject, request);
  expect(changed.project).toMatchObject({ projectId, name: synced.label, hostRef: synced });
  const changedCursor = await cursor();
  expect(changedCursor).not.toBe(priorCursor);
  expect(await callWhiteboard(server.address, owner, syncProject, request)).toEqual(changed);
  expect(await cursor()).toBe(changedCursor);
  expect(
    (await callWhiteboard(server.address, owner, resolveProject, request)).hostMetadataChanged,
  ).toBe(false);
  const root = await callWhiteboard(server.address, owner, listFolder, {
    folderId: projectId,
    pageSize: 10,
  });
  expect(root.path.at(-1)).toMatchObject({ folderId: projectId, name: synced.label });

  const labelOnly = { ...hostRef, label: '商户平台' };
  await callWhiteboard(server.address, owner, syncProject, { hostRef: labelOnly });
  await server.restart();
  expect(
    (await callWhiteboard(server.address, owner, resolveProject, { projectId })).project,
  ).toMatchObject({
    projectId,
    hostRef: { ...labelOnly, path: synced.path },
  });
  const board = await callWhiteboard(server.address, owner, createBoard, {
    projectId,
    title: '新版白板',
    commandId: 'by-studio-id-after-sync',
  });
  const page = await callWhiteboard(server.address, owner, HtmlPageService.method.createHtmlPage, {
    projectId,
    title: '新版页面',
    source: '<p>内容</p>',
    commandId: 'page-by-studio-id-after-sync',
  });
  expect(board.receipt?.outcome.value).toMatchObject({ projectId, projectName: labelOnly.label });
  expect(page.page?.entry).toMatchObject({ projectId, projectName: labelOnly.label });
});

test('follows the host identity across renames and checks the owning project on moves', async () => {
  const { createHtmlPage, manageHtmlPage } = HtmlPageService.method;
  const first = await callWhiteboard(server.address, owner, service.createBoard, {
    commandId: 'first',
    title: '结算验收',
    hostRef,
  });
  assert.equal(first.receipt?.outcome.case, 'created');
  const { boardId, projectId } = first.receipt.outcome.value;
  assert.ok(projectId);

  const renamed = { ...hostRef, label: '商户系统', path: '/moved/merchant' };
  const html = { title: '交互原型', source: '<p>结算验收</p>' };
  const bound = await callWhiteboard(server.address, owner, createHtmlPage, {
    ...html,
    commandId: 'rename-host',
    hostRef: renamed,
  });
  assert.ok(bound.page?.entry);
  expect(bound.page.entry.projectId).toBe(projectId);
  const reloaded = await callWhiteboard(server.address, owner, service.resolveProject, { hostRef });
  expect(reloaded.project).toMatchObject({ projectId, name: renamed.label, hostRef: renamed });

  const neighbor = await callWhiteboard(server.address, owner, createHtmlPage, {
    ...html,
    commandId: 'same-name',
    hostRef: { ...renamed, hostId: 'other-host' },
  });
  const otherProjectId = neighbor.page?.entry?.projectId;
  assert.ok(otherProjectId);
  expect(otherProjectId).not.toBe(projectId);
  const folderId = 'merchant-review';
  const { folder } = await callWhiteboard(server.address, owner, service.createFolder, {
    folderId,
    projectId,
    name: '走查记录',
  });
  expect(folder).toMatchObject({ folderId, projectId });
  expect(
    await callWhiteboard(server.address, owner, service.moveBoardToFolder, {
      boardId,
      folderId,
    }),
  ).toMatchObject({ boardId, folderId, projectId });
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, service.moveBoardToFolder, {
        boardId,
        folderId,
        projectId: otherProjectId,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, service.moveBoardToFolder, {
        boardId,
        projectId: otherProjectId,
      })
    ).status,
  ).toBe(409);

  const move = {
    pageId: bound.page.entry.pageId,
    expectedEntryVersion: bound.page.entry.entryVersion,
  };
  const rejected = await sendWhiteboardRequest(server.address, owner, manageHtmlPage, {
    ...move,
    commandId: 'cross-project-page',
    operation: { case: 'move', value: { projectId: otherProjectId } },
  });
  expect(rejected.status).toBe(409);
  const moved = await callWhiteboard(server.address, owner, manageHtmlPage, {
    ...move,
    commandId: 'move-page-within-project',
    operation: { case: 'move', value: { folderId, projectId } },
  });
  expect(moved.entry).toMatchObject({ folderId, projectId });

  const protectedRoot = await sendWhiteboardRequest(server.address, owner, service.renameFolder, {
    folderId: projectId,
    name: '手动改名',
  });
  expect(protectedRoot.status).toBe(400);
  const renamedFolder = await callWhiteboard(server.address, owner, service.renameFolder, {
    folderId,
    name: '第一次走查',
  });
  expect(renamedFolder.folder).toMatchObject({ folderId, projectId, name: '第一次走查' });
  const contents = await callWhiteboard(server.address, owner, service.listFolder, {
    folderId,
    projectId,
    pageSize: 20,
    includeHtmlPages: true,
  });
  expect(contents.path[0]).toMatchObject({ projectId, name: renamed.label });
  expect(
    contents.items
      .map(({ item }) => item.case)
      .toSorted((left, right) => String(left).localeCompare(String(right))),
  ).toEqual(['board', 'htmlPage']);
});

test('undoes a purpose retirement, while a later explicit enable starts without links', async () => {
  const { receipt } = await callWhiteboard(server.address, owner, service.createBoard, {
    commandId: 'new-purpose-board',
    title: '注释草稿',
    hostRef,
    purposeNames: ['用途甲', '用途乙'],
  });
  assert.equal(receipt?.outcome.case, 'created');
  const { boardId, projectId, purposes } = receipt.outcome.value;
  const purpose = purposes.find(({ name }) => name === '用途甲');
  assert.ok(projectId && purpose);
  const target = { projectId, purposeId: purpose.purposeId };
  const run = (
    input: Pick<
      MessageInitShape<typeof service.managePurpose.input>,
      'action' | 'commandId' | 'expectedVersion'
    >,
  ) => callWhiteboard(server.address, owner, service.managePurpose, { ...target, ...input });
  const readItems = async () =>
    (await callWhiteboard(server.address, owner, service.listWorks, { projectId, pageSize: 20 }))
      .items;
  const retire = await run({
    action: CatalogPurposeAction.RETIRE,
    expectedVersion: purpose.version,
    commandId: 'retire-purpose',
  });
  expect(retire.affectedWorks).toBe(1);
  assert.ok(retire.purpose);
  expect((await readItems())[0]?.item.value?.purposes.map(({ name }) => name)).toEqual(['用途乙']);

  const arranged = await callWhiteboard(server.address, owner, service.createBoard, {
    commandId: 'auto-after-retire',
    projectId,
    title: '后续草稿',
    purposeNames: ['用途甲'],
  });
  assert.equal(arranged.receipt?.outcome.case, 'created');
  expect(arranged.receipt.outcome.value.purposes).toEqual([]);
  const undo = await run({
    action: CatalogPurposeAction.UNDO_RETIRE,
    commandId: 'undo-purpose',
    expectedVersion: retire.purpose.version,
  });
  expect(undo.affectedWorks).toBe(1);
  assert.ok(undo.purpose);
  expect(
    (await readItems())
      .find(({ item }) => item.case === 'board' && item.value.boardId === boardId)
      ?.item.value?.purposes.map(({ name }) => name),
  ).toEqual(['用途乙', '用途甲']);

  await run({
    action: CatalogPurposeAction.RETIRE,
    commandId: 'retire-again',
    expectedVersion: undo.purpose.version,
  });
  const enabled = await run({ action: CatalogPurposeAction.ENABLE, commandId: 'enable-again' });
  expect(enabled.purpose?.retired).toBe(false);
  const selected = await callWhiteboard(server.address, owner, service.listWorks, {
    projectId,
    purposeIds: [target.purposeId],
    pageSize: 20,
  });
  expect(selected.items).toEqual([]);
});

test('rejects a stale purpose preview after a linked work is permanently removed', async () => {
  const { createHtmlPage, manageHtmlPage } = HtmlPageService.method;
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: 'to-remove',
    title: '临时页面',
    source: '<p>临时</p>',
    hostRef,
    purposeNames: ['临时用途'],
  });
  const entry = page?.entry;
  const purpose = entry?.purposes[0];
  assert.ok(entry?.projectId && purpose);
  const target = { projectId: entry.projectId, purposeId: purpose.purposeId };
  const preview = () =>
    callWhiteboard(server.address, owner, service.managePurpose, {
      ...target,
      action: CatalogPurposeAction.PREVIEW_RETIRE,
    });
  const before = await preview();
  expect(before.affectedWorks).toBe(1);
  assert.ok(before.purpose);
  const { entry: trashed } = await callWhiteboard(server.address, owner, manageHtmlPage, {
    pageId: entry.pageId,
    commandId: 'trash-purpose-work',
    expectedEntryVersion: entry.entryVersion,
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
  });
  assert.ok(trashed);
  await callWhiteboard(server.address, owner, manageHtmlPage, {
    pageId: entry.pageId,
    commandId: 'purge-purpose-work',
    expectedEntryVersion: trashed.entryVersion,
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.PURGE },
  });
  const stale = await sendWhiteboardRequest(server.address, owner, service.managePurpose, {
    ...target,
    action: CatalogPurposeAction.RETIRE,
    expectedVersion: before.purpose.version,
    commandId: 'retire-with-stale-preview',
  });
  expect(stale.status).toBe(409);
  expect((await preview()).affectedWorks).toBe(0);
});

test('prevents a guest or direct external agent from administering the local catalog', async () => {
  for (const actor of ['guest', 'agent']) {
    const responses = await Promise.all([
      sendWhiteboardRequest(server.address, actor, service.listProjects, {}),
      sendWhiteboardRequest(server.address, actor, service.resolveProject, { hostRef }),
      sendWhiteboardRequest(server.address, actor, service.managePurpose, {
        projectId: 'x',
        action: CatalogPurposeAction.ENABLE,
        name: 'x',
        commandId: 'x',
      }),
      sendWhiteboardRequest(server.address, actor, service.previewFolderDelete, { folderId: 'x' }),
      sendWhiteboardRequest(server.address, actor, service.deleteFolder, {
        folderId: 'x',
        recursive: true,
        commandId: 'x',
        expectedVersion: 'x',
      }),
      sendWhiteboardRequest(server.address, actor, service.restoreFolder, {
        batchId: 'x',
        commandId: 'x',
      }),
      sendWhiteboardRequest(server.address, actor, service.listDeletedFolders, {}),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(responses.map(() => 403));
  }
});

test('returns exact delete counts, rejects stale previews and restores the original subtree', async () => {
  const parent = 'fa000000-0000-4000-8000-000000000001';
  const child = 'fa000000-0000-4000-8000-000000000002';
  await callWhiteboard(server.address, owner, service.createFolder, {
    folderId: parent,
    name: '走查记录',
  });
  const preview = async () => {
    const result = await callWhiteboard(server.address, owner, service.previewFolderDelete, {
      folderId: parent,
    });
    assert.ok(result.preview);
    return result.preview;
  };
  const empty = await preview();
  await callWhiteboard(server.address, owner, service.createFolder, {
    folderId: child,
    parentFolderId: parent,
    name: '第一轮',
  });
  const { receipt } = await callWhiteboard(server.address, 'agent', service.createBoard, {
    commandId: 'nested-board',
    title: '验收白板',
    folderId: child,
  });
  assert.equal(receipt?.outcome.case, 'created');
  const board = receipt.outcome.value;
  const { createHtmlPage, getHtmlPage, manageHtmlPage } = HtmlPageService.method;
  const source = '<p>确认</p>';
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: 'nested-html-page',
    title: '验收 HTML',
    folderId: child,
    source,
  });
  assert.ok(page?.entry);
  const previouslyTrashed = await callWhiteboard(server.address, owner, createHtmlPage, {
    commandId: 'earlier-html-page',
    title: '已单独回收',
    folderId: child,
    source,
  });
  const earlierPage = previouslyTrashed.page?.entry;
  assert.ok(earlierPage);
  await callWhiteboard(server.address, owner, manageHtmlPage, {
    pageId: earlierPage.pageId,
    commandId: 'earlier-html-trash',
    expectedEntryVersion: earlierPage.entryVersion,
    operation: { case: 'lifecycle', value: HtmlPageLifecycleAction.TRASH },
  });
  const target = { folderId: parent, commandId: 'recursive-delete', recursive: true };
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, service.deleteFolder, {
        ...target,
        expectedVersion: empty.version,
      })
    ).status,
  ).toBe(409);
  const current = await preview();
  expect(current.direct).toMatchObject({ folders: 1, boards: 0, htmlPages: 0 });
  expect(current.recursive).toMatchObject({ folders: 1, boards: 1, htmlPages: 1 });
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, service.deleteFolder, {
        folderId: parent,
        expectedVersion: current.version,
        commandId: 'implicit-recursion-is-invalid',
      })
    ).status,
  ).toBe(400);
  const command = { ...target, expectedVersion: current.version };
  const { batch } = await callWhiteboard(server.address, owner, service.deleteFolder, command);
  assert.ok(batch);
  expect(
    (await callWhiteboard(server.address, owner, service.deleteFolder, command)).batch,
  ).toEqual(batch);
  const list = () =>
    callWhiteboard(server.address, owner, service.listDeletedFolders, { pageSize: 20 });
  expect((await list()).batches.map((it) => it.batchId)).toEqual([batch.batchId]);
  const request = { batchId: batch.batchId, commandId: 'restore-tree' };
  expect(
    (await callWhiteboard(server.address, owner, service.restoreFolder, request)).folder?.folderId,
  ).toBe(parent);
  expect((await list()).batches).toEqual([]);
  const contents = await callWhiteboard(server.address, owner, service.listFolder, {
    folderId: child,
    pageSize: 20,
    includeHtmlPages: true,
  });
  expect(contents.path.map((it) => it.folderId)).toEqual([parent, child]);
  expect(contents.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        item: { case: 'board', value: expect.objectContaining({ boardId: board.boardId }) },
      }),
      expect.objectContaining({
        item: { case: 'htmlPage', value: expect.objectContaining({ pageId: page.entry.pageId }) },
      }),
    ]),
  );
  expect(contents.items).toHaveLength(2);
  const restored = await callWhiteboard(server.address, owner, getHtmlPage, {
    pageId: page.entry.pageId,
    revision: page.revision,
  });
  expect(restored.page).toMatchObject({ source, revision: page.revision });
  const individualTrash = await callWhiteboard(server.address, owner, service.listWorks, {
    trashed: true,
    pageSize: 20,
  });
  expect(individualTrash.items).toMatchObject([
    { item: { case: 'htmlPage', value: { pageId: earlierPage.pageId } } },
  ]);
});
