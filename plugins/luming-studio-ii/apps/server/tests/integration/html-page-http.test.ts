import assert from 'node:assert/strict';
import type { MessageInitShape } from '@bufbuild/protobuf';
import { test } from 'vitest';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { seedSameTimeHtmlNotes } from '../support/html-page-notes.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const owner = 'html-owner';
const outsider = 'html-outsider';
const ownerFolder = 'html-owner-folder';
const foreignFolder = 'html-foreign-folder';
const { createFolder, listFolder } = BoardCatalogService.method;
const { createHtmlPage, getHtmlPage, saveHtmlPage, manageHtmlPage, listHtmlPageRevisions } =
  HtmlPageService.method;

const seed = {
  commandId: 'create-project-page',
  title: '项目测试页',
  source: '<main><button>测试内容</button></main>',
};

const server = useWhiteboardTestServer((request) => {
  const actorId = request.headers[actorHeader];
  switch (actorId) {
    case 'guest':
      return { id: owner, guestScope: 'lan' };
    case 'agent':
      return { id: owner, kind: 'agent' };
    case owner:
    case outsider:
      return { id: actorId };
    case undefined:
    default:
      return undefined;
  }
});

async function createPage(values: MessageInitShape<typeof createHtmlPage.input> = seed) {
  const { page } = await callWhiteboard(server.address, owner, createHtmlPage, values);
  assert.ok(page?.entry);
  return { ...page, entry: page.entry };
}

function createCatalogFolder(actorId: string, folderId: string) {
  return callWhiteboard(server.address, actorId, createFolder, { folderId, name: folderId });
}

test('replays the same creation after a restart and keeps folders and page reads scoped to the owner', async () => {
  await createCatalogFolder(owner, ownerFolder);
  await createCatalogFolder(outsider, foreignFolder);
  const misplaced = await sendWhiteboardRequest(server.address, owner, createHtmlPage, {
    ...seed,
    folderId: foreignFolder,
  });
  assert.equal(misplaced.status, 404);

  const request = { ...seed, title: '  项目测试页  ', folderId: ownerFolder };
  const first = await createPage(request);
  const { pageId } = first.entry;
  assert.equal(first.revision, 0n);
  assert.equal(first.entry.entryVersion, 0n);
  assert.equal(first.entry.title, seed.title);
  assert.equal(first.entry.folderId, ownerFolder);
  assert.equal(first.source, seed.source);

  await server.restart();
  assert.deepEqual(await createPage(request), first);
  const differentBody = await sendWhiteboardRequest(server.address, owner, createHtmlPage, {
    ...request,
    source: '<p>另一个内容</p>',
  });
  assert.equal(differentBody.status, 409);

  const foreignRead = await sendWhiteboardRequest(server.address, outsider, getHtmlPage, {
    pageId,
  });
  const missingRead = await sendWhiteboardRequest(server.address, outsider, getHtmlPage, {
    pageId: 'missing',
  });
  assert.equal(foreignRead.status, 404);
  assert.equal(missingRead.status, 404);
  assert.equal(await foreignRead.text(), await missingRead.text());

  const denied = await Promise.all(
    ['guest', 'agent'].map((actor) =>
      sendWhiteboardRequest(server.address, actor, getHtmlPage, { pageId }),
    ),
  );
  assert.deepEqual(
    denied.map((response) => response.status),
    [403, 403],
  );

  const move = await sendWhiteboardRequest(server.address, owner, manageHtmlPage, {
    pageId,
    commandId: 'move-to-foreign-folder',
    expectedEntryVersion: 0n,
    operation: { case: 'move', value: { folderId: foreignFolder } },
  });
  assert.equal(move.status, 404);
  const { page } = await callWhiteboard(server.address, owner, getHtmlPage, { pageId });
  assert.deepEqual(page, first);
});

test('allows exactly one writer for a source revision and independently manages the catalog entry version', async () => {
  const { entry } = await createPage();
  const firstWrite = {
    pageId: entry.pageId,
    commandId: 'writer-one',
    expectedRevision: 0n,
    source: '<p>甲</p>',
  };
  const secondWrite = { ...firstWrite, commandId: 'writer-two', source: '<p>乙</p>' };
  const [first, second] = await Promise.all([
    sendWhiteboardRequest(server.address, owner, saveHtmlPage, firstWrite),
    sendWhiteboardRequest(server.address, owner, saveHtmlPage, secondWrite),
  ]);
  const attempts = [first.status, second.status].sort((left, right) => left - right);
  assert.deepEqual(attempts, [200, 409]);

  const accepted = first.ok ? firstWrite : secondWrite;
  const { page: saved } = await callWhiteboard(server.address, owner, saveHtmlPage, accepted);
  assert.equal(saved?.revision, 1n);
  assert.equal(saved?.source, accepted.source);
  assert.equal(saved?.entry?.entryVersion, 0n);

  const rename = {
    pageId: entry.pageId,
    commandId: 'rename-project-page',
    expectedEntryVersion: 0n,
    operation: { case: 'title' as const, value: '改名' },
  };
  const { entry: renamed } = await callWhiteboard(server.address, owner, manageHtmlPage, rename);
  assert.equal(renamed?.entryVersion, 1n);
  assert.equal(renamed?.title, '改名');
  const staleRename = await sendWhiteboardRequest(server.address, owner, manageHtmlPage, {
    ...rename,
    commandId: 'second-rename',
  });
  assert.equal(staleRename.status, 409);

  const { page: replay } = await callWhiteboard(server.address, owner, saveHtmlPage, accepted);
  assert.deepEqual(replay, saved);
  const { page: edited } = await callWhiteboard(server.address, owner, saveHtmlPage, {
    ...accepted,
    commandId: 'next-revision',
    expectedRevision: 1n,
    source: '',
  });
  assert.equal(edited?.revision, 2n);
  assert.equal(edited?.source, '');
  assert.equal(edited?.entry?.entryVersion, 1n);

  const { page: historical } = await callWhiteboard(server.address, owner, getHtmlPage, {
    pageId: entry.pageId,
    revision: 0n,
  });
  assert.equal(historical?.source, seed.source);
  const revisions = await callWhiteboard(server.address, owner, listHtmlPageRevisions, {
    pageId: entry.pageId,
    pageSize: 2,
  });
  assert.deepEqual(
    revisions.revisions.map(({ revision }) => revision),
    [2n, 1n],
  );
  assert.equal(revisions.nextBeforeRevision, 1n);
  const earlier = await callWhiteboard(server.address, owner, listHtmlPageRevisions, {
    pageId: entry.pageId,
    pageSize: 2,
    beforeRevision: revisions.nextBeforeRevision,
  });
  assert.deepEqual(
    earlier.revisions.map(({ revision }) => revision),
    [0n],
  );
  assert.equal(earlier.nextBeforeRevision, undefined);
});

test('inserts an independent typed entry into the same owner folder', async () => {
  await createCatalogFolder(owner, ownerFolder);
  const page = await createPage({ ...seed, folderId: ownerFolder });
  const mixed = await callWhiteboard(server.address, owner, listFolder, {
    folderId: ownerFolder,
    pageSize: 20,
    includeHtmlPages: true,
  });
  assert.deepEqual(
    mixed.items.flatMap(({ item }) => (item.case === 'htmlPage' ? [item.value.pageId] : [])),
    [page.entry.pageId],
  );
  const legacy = await callWhiteboard(server.address, owner, listFolder, {
    folderId: ownerFolder,
    pageSize: 20,
  });
  assert.equal(
    legacy.items.some(({ item }) => item.case === 'htmlPage'),
    false,
  );
});

test('restores source history and purges saved source without allowing an old receipt to recreate the page', async () => {
  const { entry } = await createPage();
  const pageId = entry.pageId;
  const save = {
    pageId,
    commandId: 'save-before-purge',
    expectedRevision: 0n,
    source: '<main>第二版</main>',
  };
  await callWhiteboard(server.address, owner, saveHtmlPage, save);
  const op = (value: HtmlPageLifecycleAction) => ({ case: 'lifecycle' as const, value });
  const activePurge = await sendWhiteboardRequest(server.address, owner, manageHtmlPage, {
    pageId,
    commandId: 'purge-active-page',
    expectedEntryVersion: 0n,
    operation: op(HtmlPageLifecycleAction.PURGE),
  });
  assert.equal(activePurge.status, 409);

  const trash = {
    pageId,
    commandId: 'trash-project-page',
    expectedEntryVersion: 0n,
    operation: op(HtmlPageLifecycleAction.TRASH),
  };
  const discarded = await callWhiteboard(server.address, owner, manageHtmlPage, trash);
  assert.equal(discarded.entry?.entryVersion, 1n);
  const hidden = await sendWhiteboardRequest(server.address, owner, getHtmlPage, { pageId });
  assert.equal(hidden.status, 404);

  const { entry: restored } = await callWhiteboard(server.address, owner, manageHtmlPage, {
    pageId,
    commandId: 'restore-project-page',
    expectedEntryVersion: 1n,
    operation: op(HtmlPageLifecycleAction.RESTORE),
  });
  assert.equal(restored?.entryVersion, 2n);
  assert.deepEqual(await callWhiteboard(server.address, owner, manageHtmlPage, trash), discarded);
  const { page } = await callWhiteboard(server.address, owner, getHtmlPage, {
    pageId,
    revision: 0n,
  });
  assert.equal(page?.source, seed.source);
  const { page: latest } = await callWhiteboard(server.address, owner, getHtmlPage, { pageId });
  assert.equal(latest?.source, save.source);

  await callWhiteboard(server.address, owner, manageHtmlPage, {
    ...trash,
    commandId: 'trash-project-page-again',
    expectedEntryVersion: 2n,
  });
  const purge = {
    pageId,
    commandId: 'purge-project-page',
    expectedEntryVersion: 3n,
    operation: op(HtmlPageLifecycleAction.PURGE),
  };
  const purged = await callWhiteboard(server.address, owner, manageHtmlPage, purge);
  assert.equal(purged.entry?.pageId, pageId);
  assert.equal(purged.entry?.canManage, false);
  await server.restart();
  assert.deepEqual(await callWhiteboard(server.address, owner, manageHtmlPage, purge), purged);

  const createReplay = await sendWhiteboardRequest(server.address, owner, createHtmlPage, seed);
  assert.equal(createReplay.status, 404);
  const saveReplay = await sendWhiteboardRequest(server.address, owner, saveHtmlPage, save);
  assert.equal(saveReplay.status, 404);
  const history = await sendWhiteboardRequest(server.address, owner, listHtmlPageRevisions, {
    pageId,
    pageSize: 2,
  });
  assert.equal(history.status, 404);
});

test('a note freezes the viewed version, replays across restart and keeps targets owner scoped', async () => {
  const {
    createHtmlPageNote,
    getHtmlPageNote,
    listHtmlPageNotes,
    resolveHtmlPageNote,
    getHtmlPageThumbnail,
  } = HtmlPageService.method;
  const first = await createPage({ ...seed, starter: true });
  const { pageId } = first.entry;
  assert.equal(first.starter, true);
  assert.equal(
    (await callWhiteboard(server.address, owner, getHtmlPageThumbnail, { pageId, revision: 0n }))
      .png.length,
    0,
  );
  const { page } = await callWhiteboard(server.address, owner, saveHtmlPage, {
    pageId,
    commandId: 'save-new',
    expectedRevision: 0n,
    source: 'New',
  });
  assert.equal(page?.starter, false);
  const targets = [{ nodeId: 'ok', selector: '#submit', tag: 'button', excerpt: '提交' }];
  const request = {
    pageId,
    commandId: 'test-note',
    revision: 0n,
    viewportWidth: 390,
    viewportHeight: 820,
    x: 0.3,
    y: 0.1,
    width: 0.1,
    height: 0.2,
    text: '调整标题',
    steps: '填写姓名并提交',
    targets,
  };
  const { note } = await callWhiteboard(server.address, owner, createHtmlPageNote, request);
  assert.equal(note?.revision, 0n);
  assert.equal(note.targets[0]?.excerpt, '提交');
  const target = { pageId, noteId: note.noteId };
  await server.restart();
  assert.deepEqual(
    (await callWhiteboard(server.address, owner, createHtmlPageNote, request)).note,
    note,
  );
  assert.equal(
    (
      await sendWhiteboardRequest(server.address, owner, createHtmlPageNote, {
        ...request,
        text: 'changed',
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await sendWhiteboardRequest(server.address, owner, createHtmlPageNote, {
        ...request,
        width: 0.9,
      })
    ).status,
    400,
  );
  assert.equal(
    (await sendWhiteboardRequest(server.address, outsider, getHtmlPageNote, target)).status,
    404,
  );
  assert.equal(
    (await sendWhiteboardRequest(server.address, 'guest', getHtmlPageThumbnail, { pageId })).status,
    403,
  );
  const resolved = await callWhiteboard(server.address, owner, resolveHtmlPageNote, {
    ...target,
    commandId: 'resolve-note',
  });
  assert.equal(resolved.note?.resolved, true);
  const current = await callWhiteboard(server.address, owner, getHtmlPageNote, target);
  assert.deepEqual(current.note?.targets, note.targets);
  assert.equal(
    (
      await sendWhiteboardRequest(server.address, owner, createHtmlPageNote, {
        ...request,
        targets: Array(9).fill(targets[0]),
      })
    ).status,
    400,
  );
  assert.deepEqual(
    (await callWhiteboard(server.address, owner, listHtmlPageNotes, { pageId })).notes,
    [resolved.note],
  );
  const manage = (value: HtmlPageLifecycleAction, expectedEntryVersion: bigint) =>
    callWhiteboard(server.address, owner, manageHtmlPage, {
      commandId: 'transition-' + expectedEntryVersion,
      pageId,
      expectedEntryVersion,
      operation: { case: 'lifecycle', value },
    });
  await manage(HtmlPageLifecycleAction.TRASH, 0n);
  assert.equal(
    (await sendWhiteboardRequest(server.address, owner, getHtmlPageNote, target)).status,
    404,
  );
  await manage(HtmlPageLifecycleAction.RESTORE, 1n);
  assert.deepEqual(await callWhiteboard(server.address, owner, getHtmlPageNote, target), current);
  await manage(HtmlPageLifecycleAction.TRASH, 2n);
  await manage(HtmlPageLifecycleAction.PURGE, 3n);
  assert.equal(
    (await sendWhiteboardRequest(server.address, owner, createHtmlPageNote, request)).status,
    404,
  );
});

test('deletes only the selected note and preserves idempotency after restart', async () => {
  const {
    createHtmlPageNote,
    resolveHtmlPageNote,
    deleteHtmlPageNote,
    getHtmlPageNote,
    listHtmlPageNotes,
  } = HtmlPageService.method;
  const { pageId } = (await createPage()).entry;
  const other = await createPage({ ...seed, commandId: 'other' });
  const request = {
    pageId,
    commandId: 'create-note',
    revision: 0n,
    viewportWidth: 390,
    viewportHeight: 820,
    x: 0.1,
    y: 0.4,
    width: 0.3,
    height: 0.1,
    text: '修改标题',
    steps: '进入首页',
    targets: [],
  };
  const { note } = await callWhiteboard(server.address, owner, createHtmlPageNote, request);
  assert.ok(note);
  const { note: survivor } = await callWhiteboard(server.address, owner, createHtmlPageNote, {
    ...request,
    commandId: 'second-note',
  });
  const deletion = { pageId, noteId: note.noteId, commandId: 'delete-note' };
  const resolution = { ...deletion, commandId: 'resolve-note' };
  const attempt = (actor: string, args: typeof deletion) =>
    sendWhiteboardRequest(server.address, actor, deleteHtmlPageNote, args);
  assert.equal((await attempt('guest', deletion)).status, 403);
  assert.equal((await attempt('agent', deletion)).status, 403);
  assert.equal((await attempt(outsider, deletion)).status, 404);
  assert.equal((await attempt(owner, { ...deletion, pageId: other.entry.pageId })).status, 404);
  assert.equal((await attempt(owner, { ...deletion, commandId: request.commandId })).status, 409);
  await callWhiteboard(server.address, owner, resolveHtmlPageNote, resolution);
  const removed = await callWhiteboard(server.address, owner, deleteHtmlPageNote, deletion);
  assert.equal(removed.noteId, note.noteId);
  await server.restart();
  assert.deepEqual(
    await callWhiteboard(server.address, owner, deleteHtmlPageNote, deletion),
    removed,
  );
  assert.equal(
    (
      await sendWhiteboardRequest(server.address, owner, getHtmlPageNote, {
        pageId,
        noteId: note.noteId,
      })
    ).status,
    404,
  );
  assert.ok(survivor);
  assert.equal((await attempt(owner, { ...deletion, noteId: survivor.noteId })).status, 409);
  assert.equal(
    (await sendWhiteboardRequest(server.address, owner, createHtmlPageNote, request)).status,
    404,
  );
  assert.equal(
    (await sendWhiteboardRequest(server.address, owner, resolveHtmlPageNote, resolution)).status,
    404,
  );
  assert.deepEqual(
    (await callWhiteboard(server.address, owner, listHtmlPageNotes, { pageId })).notes,
    [survivor],
  );
});

test('note cursor survives deletions before and at the boundary of a same-time batch', async () => {
  const { listHtmlPageNotes, deleteHtmlPageNote } = HtmlPageService.method;
  const { pageId } = (await createPage()).entry;
  const ids = Array.from({ length: 22 }, (_, i) => 'note-' + String(i + 1).padStart(2, '0'));
  seedSameTimeHtmlNotes(server.databasePath, pageId, [...ids].reverse());
  const first = await callWhiteboard(server.address, owner, listHtmlPageNotes, {
    pageId,
    cursor: {},
  });
  assert.deepEqual(
    first.notes.map((n) => n.noteId),
    ids.slice(0, 20),
  );
  assert.equal(first.nextCursor?.noteId, ids[19]);
  assert.equal(first.nextCursor?.createdAtMillis, 1000n);
  assert.equal(first.nextOffset, undefined);
  const legacy = await callWhiteboard(server.address, owner, listHtmlPageNotes, { pageId });
  assert.equal(legacy.nextOffset, 20);
  assert.equal(legacy.nextCursor, undefined);
  assert.deepEqual(
    (
      await callWhiteboard(server.address, owner, listHtmlPageNotes, { pageId, offset: 20 })
    ).notes.map((n) => n.noteId),
    [ids[1], ids[0]],
  );

  for (const note of [first.notes[0]!, first.notes[19]!]) {
    await callWhiteboard(server.address, owner, deleteHtmlPageNote, {
      pageId,
      noteId: note.noteId,
      commandId: 'remove-' + note.noteId,
    });
  }
  await server.restart();
  const next = await callWhiteboard(server.address, owner, listHtmlPageNotes, {
    pageId,
    cursor: first.nextCursor,
  });
  assert.deepEqual(
    next.notes.map((n) => n.noteId),
    ids.slice(20),
  );
  assert.equal(next.nextCursor, undefined);
});
