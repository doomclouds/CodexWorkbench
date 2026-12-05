import { Buffer } from 'node:buffer';
import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type DescMethodUnary,
  type MessageInitShape,
} from '@bufbuild/protobuf';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { HtmlPageService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer } from '../../src/entrypoints/mcp/index.js';
import { actorHeader } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const http = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  if (typeof id === 'string') {
    return { id, guestScope: id === 'catalog-guest' ? 'local' : undefined };
  }
});
const owner = 'mcp-list-owner';

interface Artifact {
  readonly id: string;
  readonly title: string;
  readonly pinned: boolean;
  readonly entryVersion: string;
}

interface ListPage {
  readonly artifacts: readonly Artifact[];
  readonly nextCursor?: string;
  readonly nextOffset?: number;
  readonly offset?: number;
}

async function connect(actor = owner) {
  const server = createStudioMcpServer({
    html: '<html></html>',
    pluginVersion: '1.0.0',
    now: () => 0,
    allocateId: () => '11111111-1111-4111-8111-111111111111',
    createFile: () => Promise.reject(new Error('Unexpected file spool.')),
    dispatch(request, signal) {
      return fetch(new URL(request.route, http.address), {
        method: request.method,
        headers: {
          [actorHeader]: actor,
          'content-type': request.mediaType ?? '',
        },
        body: request.body instanceof Uint8Array ? Buffer.from(request.body) : request.body,
        signal,
      });
    },
    onError() {},
  });
  const client = new Client({ name: 'catalog-list-acceptance', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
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

async function catalogPanelRequest<Input extends DescMessage>(
  studio: Studio,
  method: DescMethodUnary<Input>,
  input: MessageInitShape<Input>,
) {
  const opened = await studio.call('studio_app_request', { version: 1, action: 'connect' });
  const session = opened._meta?.session as { id: string } | undefined;
  expect(session?.id).toBeTypeOf('string');
  const body = Buffer.from(toBinary(method.input, create(method.input, input))).toString('base64');
  const result = await studio.call('studio_app_request', {
    version: 1,
    action: 'request',
    sessionId: session?.id,
    service: method.parent.typeName,
    method: method.name,
    body,
  });
  const response = result._meta?.response as { status: number; body: string } | undefined;
  if (!response) {
    throw new Error('Expected a catalog response from the Studio panel bridge.');
  }

  return response;
}

test('shares per-actor workbench preferences across MCP clients and a service restart', async () => {
  const { getWorkbenchPreferences: read, updateWorkbenchPreferences: update } =
    BoardCatalogService.method;
  const first = await connect();
  const second = await connect();
  try {
    const [layout, theme] = await Promise.all([
      catalogPanelRequest(first, update, { changes: { layout: 'list', pinnedOnly: true } }),
      catalogPanelRequest(second, update, { changes: { theme: 'dark' } }),
    ]);
    expect([layout.status, theme.status]).toEqual([200, 200]);
    const invalid = await catalogPanelRequest(first, update, {
      changes: { layout: 'tiles' },
    });
    expect(invalid.status).toBe(400);
    const scope = await catalogPanelRequest(second, update, {
      changes: { pinnedOnly: false },
    });
    expect(scope.status).toBe(200);
  } finally {
    await Promise.all([first.close(), second.close()]);
  }

  await http.restart();
  const reopened = await connect();
  const otherOwner = await connect('other-catalog-owner');
  const guest = await connect('catalog-guest');
  try {
    const result = await catalogPanelRequest(reopened, read, {});
    expect(result.status).toBe(200);
    expect(fromBinary(read.output, Buffer.from(result.body, 'base64')).preferences).toMatchObject({
      layout: 'list',
      theme: 'dark',
      pinnedOnly: false,
    });
    const independent = await catalogPanelRequest(otherOwner, read, {});
    expect(
      fromBinary(read.output, Buffer.from(independent.body, 'base64')).preferences,
    ).not.toHaveProperty('layout');
    expect((await catalogPanelRequest(guest, read, {})).status).toBe(403);
    expect((await catalogPanelRequest(guest, update, { changes: { layout: 'grid' } })).status).toBe(
      403,
    );
  } finally {
    await Promise.all([reopened.close(), otherOwner.close(), guest.close()]);
  }
});

function data<T>(result: Result): T {
  const view = result.structuredContent as { data?: T } | undefined;
  if (view?.data === undefined) {
    throw new Error(
      'Expected a structured MCP result. ' + JSON.stringify(result.structuredContent),
    );
  }

  return view.data;
}

async function list(studio: Studio, args: Record<string, unknown> = {}) {
  return data<ListPage>(await studio.call('artifact_list', args));
}

test('creates and reads an independent HTML page through MCP while the workbench is closed', async () => {
  const studio = await connect();
  const outsider = await connect('outsider-page');
  const folderId = 'page-mcp-project';
  const title = '独立页面工具验收';
  const source = '<main>' + '<p>一行内容 😀</p>'.repeat(1800) + '</main>';
  try {
    expect(
      (await studio.call('folder_manage', { action: 'create', folderId, name: '页面目录' }))
        .structuredContent,
    ).toMatchObject({ ok: true });
    const input = { action: 'create', commandId: 'page-mcp-create', title, source, folderId };
    const created = await studio.call('html_page_manage', input);
    const record = data<{ page: Artifact; revision: string }>(created);
    const pageId = record.page.id;
    expect(record).toMatchObject({ page: { id: pageId, type: 'html-page', title }, revision: '0' });
    expect((await studio.call('html_page_manage', input)).structuredContent).toEqual(
      created.structuredContent,
    );
    expect((await list(studio, { query: title })).artifacts).toEqual([]);
    expect((await list(studio, { query: title, includeHtmlPages: true })).artifacts).toMatchObject([
      { id: pageId, type: 'html-page' },
    ]);
    expect(
      (await studio.call('folder_list', { folderId, includeHtmlPages: true })).structuredContent,
    ).toMatchObject({
      ok: true,
      data: { items: [{ id: pageId, type: 'html-page', name: title }] },
    });

    const noteMethod = HtmlPageService.method.createHtmlPageNote;
    const targets = [{ nodeId: 'ok', selector: '#submit', tag: 'button', excerpt: '提交' }];
    const annotated = await catalogPanelRequest(studio, noteMethod, {
      pageId,
      revision: 0n,
      commandId: 'annotate',
      text: 'review',
      viewportWidth: 390,
      viewportHeight: 640,
      width: 1,
      height: 1,
      targets,
    });
    expect(annotated.status).toBe(200);
    const { note } = fromBinary(noteMethod.output, Buffer.from(annotated.body, 'base64'));
    const readNote = { action: 'note', pageId, noteId: note?.noteId };
    const response = await studio.call('html_page_read', readNote);
    expect(response.structuredContent).toMatchObject({
      ok: true,
      data: { revision: '0', text: 'review' },
    });
    expect(response.content).toEqual([]);
    expect(response.structuredContent).toMatchObject({ data: { targets } });
    expect(response._meta).toBeUndefined();
    expect((await outsider.call('html_page_read', readNote)).isError).toBe(true);

    const first = data<{ html: string; nextCursor: string }>(
      await studio.call('html_page_read', { action: 'source', pageId }),
    );
    expect(first.nextCursor).toBeTypeOf('string');
    const save = await studio.call('html_page_manage', {
      action: 'save',
      pageId,
      commandId: 'page-mcp-save',
      expectedRevision: record.revision,
      source: '<button>新版</button>',
    });
    expect(save.structuredContent).toMatchObject({ ok: true, data: { revision: '1' } });
    const stale = await studio.call('html_page_read', {
      action: 'source',
      pageId,
      cursor: first.nextCursor,
    });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CURSOR_STALE' } });
    const continuation = data<{ html: string; offset: number }>(
      await studio.call('html_page_read', {
        action: 'source',
        pageId,
        revision: '0',
        cursor: first.nextCursor,
      }),
    );
    expect(continuation.offset).toBe(first.html.length);
    expect(source.startsWith(first.html + continuation.html)).toBe(true);
    expect(
      (await studio.call('html_page_read', { action: 'versions', pageId })).structuredContent,
    ).toMatchObject({ data: { revisions: [{ revision: '1' }, { revision: '0' }] } });
    expect(
      (await outsider.call('html_page_read', { action: 'source', pageId })).structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  } finally {
    await Promise.all([studio.close(), outsider.close()]);
  }
});

async function manage(studio: Studio, args: Record<string, unknown>) {
  const result = await studio.call('artifact_manage', args);
  expect(result.structuredContent, JSON.stringify(result.structuredContent)).toMatchObject({
    ok: true,
  });

  return data<{ artifact: Artifact }>(result).artifact;
}

function createBoard(studio: Studio, slug: string) {
  return manage(studio, { action: 'create', commandId: 'create-' + slug, title: slug });
}

test('lists nested folders with paging and the original board ID, scoped to the caller', async () => {
  const studio = await connect();
  const visitor = await connect('mcp-folder-visitor');
  try {
    const board = await createBoard(studio, 'FolderDiagram');
    const rootBoard = await createBoard(studio, 'RootDiagram');
    const { createFolder, moveBoardToFolder } = BoardCatalogService.method;
    const project = 'c1c2f3900cb44a7bb7c273ed95e7c460';
    const design = 'bef8f66cb6b9426c8de419695b3f45fe';
    expect(
      (await catalogPanelRequest(studio, createFolder, { folderId: project, name: '项目' })).status,
    ).toBe(200);
    expect(
      (
        await catalogPanelRequest(studio, createFolder, {
          folderId: design,
          parentFolderId: project,
          name: '设计',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await catalogPanelRequest(studio, moveBoardToFolder, {
          boardId: board.id,
          folderId: design,
        })
      ).status,
    ).toBe(200);

    const first = await studio.call('folder_list', { pageSize: 1 });
    expect(data(first)).toMatchObject({
      path: [],
      items: [{ type: 'folder', id: project, name: '项目' }],
      nextOffset: 1,
    });
    const next = await studio.call('folder_list', { pageSize: 1, offset: 1 });
    expect(data(next)).toMatchObject({
      items: [{ type: 'whiteboard', id: rootBoard.id, name: rootBoard.title }],
    });
    const nested = await studio.call('folder_list', { folderId: design });
    expect(data(nested)).toMatchObject({
      path: [
        { type: 'folder', id: project, name: '项目' },
        { type: 'folder', id: design, name: '设计' },
      ],
      items: [{ type: 'whiteboard', id: board.id, name: board.title }],
    });
    const read = await studio.call('artifact_read', { boardId: board.id, mode: 'summary' });
    expect(read.structuredContent).toMatchObject({ ok: true });
    expect(data(await visitor.call('folder_list', {}))).toMatchObject({ path: [], items: [] });
    const hidden = await visitor.call('folder_list', { folderId: design });
    expect(hidden.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
  } finally {
    await Promise.all([studio.close(), visitor.close()]);
  }
});

function updateBoard(studio: Studio, board: Artifact, action: 'pin' | 'trash' | 'restore') {
  return manage(studio, {
    action,
    commandId: action + '-' + board.title,
    artifactId: board.id,
    expectedEntryVersion: board.entryVersion,
    ...(action === 'pin' ? { pinned: true } : {}),
  });
}

test('manages folders and board placement over MCP before opening any workbench panel', async () => {
  const studio = await connect();
  const visitor = await connect('mcp-folder-write-visitor');
  const guest = await connect('catalog-guest');
  const project = 'mcp-project';
  const archive = 'mcp-archive';
  try {
    const original = await createBoard(studio, 'ExistingBoard');
    expect(
      (await studio.call('folder_manage', { action: 'create', folderId: project, name: '项目' }))
        .structuredContent,
    ).toMatchObject({
      ok: true,
      data: { folder: { id: project, name: '项目' } },
    });
    await studio.call('folder_manage', {
      action: 'create',
      folderId: archive,
      parentFolderId: project,
      name: '归档',
    });
    await studio.call('folder_manage', { action: 'rename', folderId: archive, name: '验收' });
    expect(data(await studio.call('folder_list', { folderId: project }))).toMatchObject({
      items: [{ type: 'folder', id: archive, name: '验收' }],
    });

    const creation = {
      action: 'create',
      commandId: 'mcp-create-review',
      title: '验收清单',
      folderId: archive,
    };
    const created = await studio.call('artifact_manage', creation);
    expect(created.structuredContent).toMatchObject({ ok: true, data: { folderId: archive } });
    const { artifact: board } = data<{ artifact: Artifact }>(created);
    expect((await studio.call('artifact_manage', creation)).structuredContent).toEqual(
      created.structuredContent,
    );

    for (const changed of [{ title: '其他标题' }, { folderId: project }]) {
      expect(
        (await studio.call('artifact_manage', { ...creation, ...changed })).structuredContent,
      ).toMatchObject({
        ok: false,
        error: { code: 'COMMAND_ID_REUSE' },
      });
    }
    const absent = await studio.call('artifact_manage', {
      ...creation,
      commandId: 'no-target',
      title: 'MissingFolderBoard',
      folderId: 'missing-folder',
    });
    expect(absent.structuredContent).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect((await list(studio, { query: 'MissingFolderBoard' })).artifacts).toEqual([]);

    const move = { action: 'move', boardId: original.id, folderId: archive };
    for (const attempt of [1, 2]) {
      const moved = await studio.call('artifact_manage', move);
      expect(moved.structuredContent, String(attempt)).toMatchObject({
        ok: true,
        data: { boardId: original.id, folderId: archive },
      });
    }
    const listing = await studio.call('folder_list', { folderId: archive });
    expect(data(listing)).toMatchObject({
      path: [
        { type: 'folder', id: project, name: '项目' },
        { type: 'folder', id: archive, name: '验收' },
      ],
      items: expect.arrayContaining([
        { type: 'whiteboard', id: original.id, name: original.title },
        { type: 'whiteboard', id: board.id, name: '验收清单' },
      ]),
    });
    const panel = await catalogPanelRequest(studio, BoardCatalogService.method.listFolder, {
      folderId: archive,
      pageSize: 10,
    });
    expect(panel.status).toBe(200);
    const view = fromBinary(
      BoardCatalogService.method.listFolder.output,
      Buffer.from(panel.body, 'base64'),
    );
    expect(view.items).toHaveLength(2);
    expect(
      new Set(
        view.items.map(({ item }) => (item.case === 'board' ? item.value.boardId : undefined)),
      ),
    ).toEqual(new Set([original.id, board.id]));

    expect(
      (await studio.call('artifact_read', { boardId: original.id, mode: 'summary' }))
        .structuredContent,
    ).toMatchObject({ ok: true });
    expect(
      (await visitor.call('folder_manage', { action: 'rename', folderId: archive, name: '私有' }))
        .structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect((await guest.call('artifact_manage', move)).structuredContent).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });

    for (const boardId of [original.id, board.id]) {
      expect(
        (await studio.call('artifact_manage', { action: 'move', boardId })).structuredContent,
      ).toMatchObject({ ok: true, data: { boardId, folderId: null } });
    }
    expect(data(await studio.call('folder_list', { folderId: archive }))).toMatchObject({
      items: [],
    });
    expect(
      (await studio.call('artifact_manage', { action: 'receipt', commandId: creation.commandId }))
        .structuredContent,
    ).toEqual(created.structuredContent);
  } finally {
    await Promise.all([studio.close(), visitor.close(), guest.close()]);
  }
});

test('lists active and owned recycled boards with search, pin filters, sort and management versions', async () => {
  const studio = await connect();
  const visitor = await connect('mcp-list-visitor');
  try {
    const alpha = await createBoard(studio, 'Alpha');
    const beta = await createBoard(studio, 'Beta');
    const charlie = await createBoard(studio, 'Charlie');
    const delta = await createBoard(studio, 'Delta');
    await updateBoard(studio, beta, 'pin');
    await updateBoard(studio, charlie, 'trash');
    await updateBoard(studio, await updateBoard(studio, delta, 'pin'), 'trash');

    const active = await list(studio, { trashed: false, pinned: false, sort: 'title' });
    expect(active.artifacts.map(({ title }) => title)).toEqual(['Beta', 'Alpha']);
    expect(active.artifacts[1]).toMatchObject({
      id: alpha.id,
      type: 'whiteboard',
      canManage: true,
      entryVersion: alpha.entryVersion,
      revision: '0',
      updatedAt: expect.any(String),
    });
    expect((await list(studio, { pinned: true })).artifacts.map(({ id }) => id)).toEqual([beta.id]);
    expect((await list(studio, { query: '  aLPhA  ' })).artifacts.map(({ id }) => id)).toEqual([
      alpha.id,
    ]);
    const trash = await list(studio, { trashed: true, sort: 'title' });
    expect(trash.artifacts.map(({ title }) => title)).toEqual(['Charlie', 'Delta']);
    expect(
      (await list(studio, { trashed: true, sort: 'recent' })).artifacts.map(({ title }) => title),
    ).toEqual(['Delta', 'Charlie']);
    const pinnedTrash = await list(studio, { trashed: true, pinned: true });
    expect(pinnedTrash.artifacts[0]).toMatchObject({
      id: delta.id,
      pinned: true,
      trashedAt: expect.any(String),
    });
    expect(pinnedTrash.artifacts).toHaveLength(1);
    expect((await list(visitor, { trashed: true })).artifacts).toEqual([]);

    const trashFirst = await list(studio, { trashed: true, sort: 'title', limit: 1 });
    expect(trashFirst.nextCursor).toBeTypeOf('string');
    const trashSecond = await list(studio, {
      trashed: true,
      sort: 'title',
      cursor: trashFirst.nextCursor,
    });
    expect(trashSecond.artifacts.map(({ id }) => id)).toEqual([delta.id]);

    const [selected] = pinnedTrash.artifacts;
    if (!selected) {
      throw new Error('Expected the pinned recycled board');
    }

    const restored = await updateBoard(studio, selected, 'restore');
    expect((await list(studio, { pinned: true })).artifacts.map(({ id }) => id)).toContain(
      restored.id,
    );
    expect((await list(studio, { trashed: true })).artifacts.map(({ id }) => id)).toEqual([
      charlie.id,
    ]);
  } finally {
    await Promise.all([studio.close(), visitor.close()]);
  }
});

test('paginates the exact catalog query and rejects mismatched cursor scopes and offsets', async () => {
  const studio = await connect();
  const visitor = await connect('mcp-cursor-visitor');
  try {
    await createBoard(studio, 'map-Alpha');
    await createBoard(studio, 'map-Beta');
    await createBoard(studio, 'map-Charlie');
    const scope = { query: 'map-', sort: 'title' };
    const first = await list(studio, { ...scope, limit: 1 });
    expect(first).toMatchObject({ artifacts: [{ title: 'map-Alpha' }], offset: 0, nextOffset: 1 });
    expect(first.nextCursor).toBeTypeOf('string');
    const cursor = first.nextCursor;
    const second = await list(studio, { ...scope, pageSize: 1, cursor });
    expect(second).toMatchObject({ artifacts: [{ title: 'map-Beta' }] });
    expect(second.offset).toBeUndefined();
    const offset = await list(studio, { ...scope, limit: 1, offset: 1 });
    expect(offset).toMatchObject({ artifacts: [{ title: 'map-Beta' }], offset: 1, nextOffset: 2 });
    const last = await list(studio, { ...scope, pageSize: 1, cursor: offset.nextCursor });
    expect(last.artifacts.map(({ title }) => title)).toEqual(['map-Charlie']);
    expect(last.nextCursor).toBeUndefined();

    const invalid = [
      { ...scope, query: 'different', cursor },
      { ...scope, pinned: true, cursor },
      { ...scope, sort: 'recent', cursor },
      { ...scope, trashed: true, cursor },
      { ...scope, cursor, offset: 0 },
      { ...scope, limit: 1, pageSize: 2 },
    ];

    for (const request of invalid) {
      expect((await studio.call('artifact_list', request)).structuredContent).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT' },
      });
    }
    expect(
      (await visitor.call('artifact_list', { ...scope, cursor })).structuredContent,
    ).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
  } finally {
    await Promise.all([studio.close(), visitor.close()]);
  }
});
