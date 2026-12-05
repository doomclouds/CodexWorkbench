import assert from 'node:assert/strict';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  CatalogPurposeAction,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { HtmlPageService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { expect, test } from 'vitest';
import { callWhiteboard, sendWhiteboardRequest } from '../support/whiteboard-client.js';
import { emulatePurposeTableBeforeTags } from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const { createBoard, managePurpose, listWorks, resolveProject } = BoardCatalogService.method;
const { createHtmlPage, getHtmlPage } = HtmlPageService.method;

type PurposeInput = MessageInitShape<typeof managePurpose.input>;

const owner = 'tag-owner';
const server = useWhiteboardTestServer();
const hostRef = { hostId: 'local', projectId: 'tag-project-host-id', label: '项目' };

async function projectBoard(commandId: string, purposeNames?: string[], ref = hostRef) {
  const result = await callWhiteboard(server.address, owner, createBoard, {
    hostRef: ref,
    commandId,
    title: commandId,
    purposeNames,
  });
  assert.equal(result.receipt?.outcome.case, 'created');
  const board = result.receipt.outcome.value;
  assert.ok(board.projectId);
  return { ...board, projectId: board.projectId };
}

function list(projectId: string) {
  return callWhiteboard(server.address, owner, managePurpose, {
    projectId,
    action: CatalogPurposeAction.LIST,
  });
}

test('opens the earlier purpose schema and keeps IDs, assignments, retirement and creation replay', async () => {
  const first = await projectBoard('before-tags', ['原型']);
  const legacy = first.purposes[0];
  assert.ok(legacy);
  const { projectId } = first;
  const html = {
    commandId: 'legacy-html',
    title: '原型 HTML',
    source: '<p>保留内容</p>',
    projectId,
    purposeNames: ['原型', '暂停'],
  };
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, html);
  const inactive = page?.entry?.purposes.find((tag) => tag.name === '暂停');
  assert.ok(page?.entry && inactive);
  const retire = {
    projectId,
    commandId: 'legacy-retired',
    action: CatalogPurposeAction.RETIRE,
    purposeId: inactive.purposeId,
    expectedVersion: inactive.version,
  };
  const { purpose: retired } = await callWhiteboard(server.address, owner, managePurpose, retire);
  assert.ok(retired);
  const attach = {
    projectId,
    commandId: 'legacy-assignment',
    action: CatalogPurposeAction.ATTACH,
    purposeId: legacy.purposeId,
    workId: page.entry.pageId,
    workKind: CatalogWorkKind.HTML_PAGE,
  };
  const firstAttachment = await callWhiteboard(server.address, owner, managePurpose, attach);
  expect(firstAttachment).toMatchObject({ affectedWorks: 0, purpose: { affectedWorks: 2 } });
  emulatePurposeTableBeforeTags(server.databasePath, {
    board: 'before-tags',
    html: html.commandId,
    purposes: [retire.commandId, attach.commandId],
  });
  await server.restart();

  const replay = await projectBoard('before-tags', ['原型']);
  expect(replay).toMatchObject({ boardId: first.boardId, purposes: [{ color: '#64748B' }] });
  expect(replay.purposes[0]?.affectedWorks).toBeUndefined();
  const htmlReplay = await callWhiteboard(server.address, owner, createHtmlPage, html);
  expect(htmlReplay.page?.entry?.pageId).toBe(page.entry.pageId);
  expect(
    htmlReplay.page?.entry?.purposes.map(({ purposeId, affectedWorks }) => [
      purposeId,
      affectedWorks,
    ]),
  ).toEqual(page.entry.purposes.map(({ purposeId }) => [purposeId, undefined]));
  const attachmentReplay = await callWhiteboard(server.address, owner, managePurpose, attach);
  expect(attachmentReplay).toMatchObject({
    affectedWorks: 0,
    purpose: { purposeId: legacy.purposeId, version: firstAttachment.purpose?.version },
  });
  expect(attachmentReplay.purpose?.affectedWorks).toBeUndefined();
  expect(
    attachmentReplay.purposes.map(({ purposeId, affectedWorks }) => [purposeId, affectedWorks]),
  ).toEqual([[legacy.purposeId, undefined]]);
  const retireReplay = await callWhiteboard(server.address, owner, managePurpose, retire);
  expect(retireReplay).toMatchObject({ affectedWorks: 1, purpose: retired });
  const resolved = await callWhiteboard(server.address, owner, resolveProject, { projectId });
  expect(resolved.purposes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        purposeId: legacy.purposeId,
        color: '#64748B',
        retired: false,
        affectedWorks: 2,
      }),
      expect.objectContaining({
        purposeId: retired.purposeId,
        color: '#64748B',
        retired: true,
        affectedWorks: 1,
        version: retired.version,
      }),
    ]),
  );
  const items = await callWhiteboard(server.address, owner, listWorks, {
    projectId,
    pageSize: 10,
    purposeIds: [legacy.purposeId],
  });
  expect(items.items).toHaveLength(2);
  for (const { item } of items.items) {
    expect(item.value?.purposes).toMatchObject([
      { purposeId: legacy.purposeId, color: '#64748B', affectedWorks: 2 },
    ]);
  }
});

test('creates and assigns a project tag atomically, reuses it, and rejects conflicting updates', async () => {
  const board = await projectBoard('tag-management');
  const { projectId } = board;
  const other = await projectBoard('other-project', [], {
    ...hostRef,
    projectId: 'second-project',
  });
  const target = { projectId, workId: board.boardId, workKind: CatalogWorkKind.WHITEBOARD };
  const create = {
    action: CatalogPurposeAction.CREATE,
    commandId: 'create-and-attach',
    ...target,
    name: ' 设计原型 ',
    color: '#53aa7b',
  };
  const run = (request: PurposeInput) =>
    callWhiteboard(server.address, owner, managePurpose, request);
  const attempt = (request: Parameters<typeof run>[0]) =>
    sendWhiteboardRequest(server.address, owner, managePurpose, request);
  expect(
    (await sendWhiteboardRequest(server.address, 'outsider', managePurpose, create)).status,
  ).toBe(404);
  expect((await attempt({ ...create, workId: other.boardId, name: '不应创建' })).status).toBe(404);
  expect((await list(projectId)).purposes).toEqual([]);
  const first = await run(create);
  const { purpose } = first;
  assert.ok(purpose);
  expect(first).toMatchObject({ created: true, affectedWorks: 1, purposes: [purpose] });
  expect(purpose).toMatchObject({ name: '设计原型', color: '#53AA7B', affectedWorks: 1 });
  expect(
    await run({
      projectId: other.projectId,
      action: CatalogPurposeAction.CREATE,
      name: purpose.name,
      commandId: 'same-name-in-other-project',
    }),
  ).toMatchObject({ created: true, purpose: { color: '#64748B', affectedWorks: 0 } });
  const readCursor = async () =>
    (await callWhiteboard(server.address, owner, listWorks, { pageSize: 10 })).catalogCursor;
  const cursorBeforeReplay = await readCursor();
  const { catalogCursor, ...firstReceipt } = first;
  expect(catalogCursor).toBeTypeOf('string');
  expect(await run(create)).toEqual(firstReceipt);
  expect(await readCursor()).toBe(cursorBeforeReplay);
  expect((await attempt({ ...create, color: '#000000' })).status).toBe(409);
  expect(await run({ ...create, commandId: 'reuse-name', color: '#000000' })).toMatchObject({
    purpose,
    created: false,
    affectedWorks: 0,
  });
  expect(await readCursor()).toBe(cursorBeforeReplay);
  const { purpose: second } = await run({
    ...create,
    commandId: 'attach-second',
    name: '待评审',
  });
  assert.ok(second);
  const update = {
    projectId,
    action: CatalogPurposeAction.UPDATE,
    purposeId: purpose.purposeId,
    expectedVersion: purpose.version,
    commandId: 'update-tag',
    color: '#ff227c',
  };
  expect((await attempt({ ...update, name: second.name })).status).toBe(409);
  expect((await attempt({ ...update, color: 'red' })).status).toBe(400);
  expect((await list(projectId)).purposes).toContainEqual(purpose);
  const changed = await run({ ...update, name: '新名称' });
  expect(changed.affectedWorks).toBe(1);
  expect(changed.purpose).toMatchObject({
    purposeId: purpose.purposeId,
    name: '新名称',
    color: '#FF227C',
    affectedWorks: 1,
  });
  expect((await attempt({ ...update, commandId: 'stale-tag-version' })).status).toBe(409);
  const remove = {
    ...target,
    action: CatalogPurposeAction.DETACH,
    purposeId: purpose.purposeId,
    commandId: 'detach-tag',
  };
  const removed = await run(remove);
  expect(removed).toMatchObject({ affectedWorks: 1, purposes: [second] });
  expect(removed.catalogCursor).toBe(await readCursor());
  const noChange = await run({ ...remove, commandId: 'detach-again' });
  expect(noChange).toMatchObject({
    affectedWorks: 0,
    purpose: removed.purpose,
    purposes: [second],
  });
  expect(noChange.catalogCursor).toBeUndefined();
  expect(await readCursor()).toBe(removed.catalogCursor);
  await server.restart();
  const { catalogCursor: updateCursor, ...changeReceipt } = changed;
  expect(updateCursor).toBeTypeOf('string');
  expect(await run({ ...update, name: '新名称' })).toEqual(changeReceipt);
  expect((await list(projectId)).purposes).toContainEqual(
    expect.objectContaining({ purposeId: purpose.purposeId, affectedWorks: 0, color: '#FF227C' }),
  );
});

test('whiteboard and HTML creation use existing in-project tag IDs on the first write and replay', async () => {
  const project = await projectBoard('existing-project', ['原型', '待审']);
  const { projectId } = project;
  const tagIds = project.purposes.map((tag) => tag.purposeId);
  const board = {
    projectId,
    commandId: 'valid-board',
    title: '白板',
    tagIds: [...tagIds, ...tagIds],
    purposeNames: [' 原型 ', '原型'],
  };
  const page = { projectId, commandId: 'valid-page', title: '页面', source: '<p>内容</p>', tagIds };
  const invalid = { ...board, commandId: 'invalid-board', tagIds: [...tagIds, 'missing'] };
  expect((await sendWhiteboardRequest(server.address, owner, createBoard, invalid)).status).toBe(
    404,
  );
  const missing = { ...page, commandId: 'invalid-page', tagIds: ['missing'] };
  expect((await sendWhiteboardRequest(server.address, owner, createHtmlPage, missing)).status).toBe(
    404,
  );
  const savedBoard = await callWhiteboard(server.address, owner, createBoard, board);
  assert.equal(savedBoard.receipt?.outcome.case, 'created');
  const savedPage = await callWhiteboard(server.address, owner, createHtmlPage, page);
  assert.ok(savedPage.page?.entry);
  const listIds = (tags: readonly { purposeId: string }[]) =>
    tags.map((tag) => tag.purposeId).sort();
  expect(listIds(savedBoard.receipt.outcome.value.purposes)).toEqual(tagIds.toSorted());
  expect(listIds(savedPage.page.entry.purposes)).toEqual(tagIds.toSorted());
  expect(
    savedBoard.receipt.outcome.value.purposes.every(
      ({ affectedWorks, version }) => affectedWorks === 2 && version === 3n,
    ),
  ).toBe(true);
  expect(
    savedPage.page.entry.purposes.every(
      ({ affectedWorks, version }) => affectedWorks === 3 && version === 4n,
    ),
  ).toBe(true);
  const [firstTag] = (await list(projectId)).purposes;
  assert.ok(firstTag);
  await callWhiteboard(server.address, owner, managePurpose, {
    projectId,
    action: CatalogPurposeAction.RETIRE,
    purposeId: firstTag.purposeId,
    expectedVersion: firstTag.version,
    commandId: 'retire-before-create',
  });
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, createHtmlPage, {
        ...page,
        commandId: 'retired-page',
      })
    ).status,
  ).toBe(409);
  expect(
    await callWhiteboard(server.address, owner, createBoard, {
      ...board,
      tagIds: tagIds.toReversed(),
    }),
  ).toEqual(savedBoard);
  expect(await callWhiteboard(server.address, owner, createHtmlPage, page)).toEqual(savedPage);
  const latest = await callWhiteboard(server.address, owner, getHtmlPage, {
    pageId: savedPage.page.entry.pageId,
  });
  expect(latest.page?.entry?.purposes.map((tag) => tag.purposeId)).toEqual(
    tagIds.filter((id) => id !== firstTag.purposeId),
  );
});
