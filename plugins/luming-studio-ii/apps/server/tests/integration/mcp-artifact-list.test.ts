import { Buffer } from 'node:buffer';
import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type DescMethodUnary,
  type MessageInitShape,
} from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  BoardSortOrder,
  CatalogPurposeAction,
  CatalogTagMatch,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { HtmlPageService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer } from '../../src/entrypoints/mcp/index.js';
import { actorHeader, callWhiteboard } from '../support/whiteboard-client.js';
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

interface TaggedArtifact extends Artifact {
  readonly projectId: string;
  readonly folderId: string;
  readonly type: 'whiteboard' | 'html-page';
  readonly tags: readonly { readonly tagId: string; readonly name: string }[];
  readonly purposes: readonly { readonly purposeId: string; readonly name: string }[];
  readonly nextTagOffset?: number;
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
    listTools: () => client.listTools(),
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

function panelCatalogRpc(studio: Studio) {
  return async function call<Input extends DescMessage, Output extends DescMessage>(
    method: DescMethodUnary<Input, Output>,
    input: MessageInitShape<Input>,
  ) {
    const response = await catalogPanelRequest(studio, method, input);
    expect(response.status, method.name).toBe(200);
    return fromBinary(method.output, Buffer.from(response.body, 'base64'));
  };
}

test('the panel can apply, recolor and query the same project tag through its session', async () => {
  const studio = await connect();
  const call = panelCatalogRpc(studio);
  const methods = BoardCatalogService.method;
  try {
    const hostRef = { hostId: 'local', projectId: 'review-deck', label: 'PPT' };
    const { receipt } = await call(methods.createBoard, {
      commandId: 'create-panel-deck',
      title: '演示',
      hostRef,
      purposeNames: ['原型'],
    });
    const outcome = receipt?.outcome;
    if (outcome?.case !== 'created') {
      throw new Error('Expected the workbench panel to create a board.');
    }

    const { boardId, projectId, purposes } = outcome.value;
    const { purpose: review } = await call(methods.managePurpose, {
      action: CatalogPurposeAction.CREATE,
      commandId: 'tag-panel-deck',
      projectId,
      name: '待评审',
      color: '#336699',
      workKind: CatalogWorkKind.WHITEBOARD,
      workId: boardId,
    });

    if (!review) {
      throw new Error('Expected the panel to receive the tag it attached.');
    }

    await call(methods.managePurpose, {
      action: CatalogPurposeAction.UPDATE,
      commandId: 'edit-panel-tag',
      projectId,
      purposeId: review.purposeId,
      expectedVersion: review.version,
      name: '评审中',
      color: '#557799',
    });
    const [prototype] = purposes;
    if (!prototype) {
      throw new Error('Expected the initial project tag.');
    }

    const filtered = await call(methods.listWorks, {
      projectId,
      pageSize: 10,
      tagFilter: { ids: [prototype.purposeId, review.purposeId], match: CatalogTagMatch.ALL },
    });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0]?.item.value).toMatchObject({
      boardId,
      purposes: expect.arrayContaining([
        expect.objectContaining({ purposeId: review.purposeId, name: '评审中', color: '#557799' }),
      ]),
    });
  } finally {
    await studio.close();
  }
});

test('the workbench panel can list projects, classify works and recover a folder batch', async () => {
  const studio = await connect();
  const methods = BoardCatalogService.method;
  const hostRef = { hostId: 'local', projectId: 'merchant-panel', label: '商户端' };
  const call = panelCatalogRpc(studio);
  try {
    expect((await call(methods.resolveProject, { hostRef })).project).toBeUndefined();
    await call(methods.createBoard, {
      commandId: 'first-panel-work',
      title: '结算页草图',
      hostRef,
      purposeNames: ['设计原型'],
    });
    const { projects } = await call(methods.listProjects, {});
    const projectId = projects.find(
      (project) => project.hostRef?.projectId === hostRef.projectId,
    )?.projectId;
    expect(projectId).toBeTruthy();
    const found = await call(methods.listWorks, { projectId, query: '结算页', pageSize: 10 });
    expect(found.items).toHaveLength(1);
    const purposes = await call(methods.managePurpose, {
      projectId,
      action: CatalogPurposeAction.LIST,
    });
    expect(purposes.purposes.map(({ name }) => name)).toContain('设计原型');

    const folderId = 'panel-review-round';
    await call(methods.createFolder, { projectId, folderId, name: '走查记录' });
    const { preview } = await call(methods.previewFolderDelete, { folderId });
    expect(preview?.folder?.folderId).toBe(folderId);
    const { batch } = await call(methods.deleteFolder, {
      folderId,
      expectedVersion: preview?.version,
      recursive: true,
      commandId: 'trash-panel-folder',
    });
    const deleted = await call(methods.listDeletedFolders, { projectId, pageSize: 10 });
    expect(deleted.batches.map(({ batchId }) => batchId)).toContain(batch?.batchId);
    const restored = await call(methods.restoreFolder, {
      batchId: batch?.batchId,
      commandId: 'restore-panel-folder',
    });
    expect(restored.folder?.folderId).toBe(folderId);
  } finally {
    await studio.close();
  }
});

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

test.each([
  { works: 20, tagCount: 12, nameLength: 195 },
  { works: 10, tagCount: 28, nameLength: 90 },
])('pages $works works with $tagCount large tags each', async ({ works, tagCount, nameLength }) => {
  const studio = await connect();
  const hostRef = { hostId: 'local', projectId: 'work-list-byte-budget', label: '项目' };
  const purposeNames = Array.from(
    { length: tagCount },
    (_, index) => String(index).padStart(2, '0') + '资'.repeat(nameLength),
  );
  const items = Array.from({ length: works }, (_, index) => ({
    title: '作品 ' + String(index).padStart(2, '0'),
    commandId: 'works-bytes-' + index,
    hostRef,
    purposeNames,
  }));

  try {
    for (const [index, item] of items.entries()) {
      if (index % 2 === 0) {
        data(await studio.call('artifact_manage', { action: 'create', ...item }));
      } else {
        data(
          await studio.call('html_page_manage', {
            action: 'create',
            source: '<p>作品</p>',
            ...item,
          }),
        );
      }
    }

    const request = { query: '作品', includeHtmlPages: true, sort: 'title', pageSize: works };
    const fetched: TaggedArtifact[] = [];
    let cursor: string | undefined;
    do {
      const page = data<{ artifacts: TaggedArtifact[]; nextCursor?: string; nextOffset?: number }>(
        await studio.call('artifact_list', { ...request, cursor }),
      );
      expect(page.artifacts.length).toBeGreaterThan(0);
      expect(page.artifacts.length).toBeLessThan(works);
      if (!cursor) {
        expect(page.nextOffset).toBe(page.artifacts.length);
      }
      fetched.push(...page.artifacts);
      cursor = page.nextCursor;
      expect(fetched.length).toBeLessThanOrEqual(works);
    } while (cursor);
    expect(fetched.map(({ title }) => title)).toEqual(items.map(({ title }) => title));
    for (const work of fetched) {
      expect(work.tags.map(({ name }) => name)).toEqual(purposeNames);
      expect(work.purposes.map(({ purposeId }) => purposeId)).toEqual(
        work.tags.map(({ tagId }) => tagId),
      );
      expect(work.nextTagOffset).toBeUndefined();
    }
  } finally {
    await studio.close();
  }
});

test('finds a large single work, reads all tags in separate pages, and continues from a legacy board cursor', async () => {
  const studio = await connect();
  const other = await connect('tag-page-other-actor');
  const hostRef = { hostId: 'local', projectId: 'single-work-tag-budget', label: '项目' };
  const purposeNames = Array.from(
    { length: 55 },
    (_, index) => String(index).padStart(2, '0') + '签'.repeat(198),
  );

  try {
    const urls = { query: '候选 ', sort: 'title', pageSize: 3 };
    const create = async (letter: string, names: string[] = []) =>
      data<{ artifact: TaggedArtifact }>(
        await studio.call('artifact_manage', {
          action: 'create',
          commandId: 'single-work-' + letter,
          title: urls.query + letter,
          hostRef,
          purposeNames: names,
        }),
      ).artifact;
    const small = await create('A', ['首件']);
    const large = await create('B', purposeNames);
    const last = await create('C', ['尾件']);
    data(
      await studio.call('html_page_manage', {
        action: 'create',
        commandId: 'single-work-html',
        title: urls.query + 'D',
        source: '<p>独立 HTML</p>',
        projectId: small.projectId,
      }),
    );
    const { boards, nextCursor } = await panelCatalogRpc(studio)(
      BoardCatalogService.method.listBoards,
      {
        query: urls.query,
        order: BoardSortOrder.TITLE,
        pageSize: 1,
      },
    );
    expect(boards.map(({ boardId }) => boardId)).toEqual([small.id]);
    expect(nextCursor).toBeDefined();

    const plain = data<{ artifacts: TaggedArtifact[]; nextCursor?: string }>(
      await studio.call('artifact_list', urls),
    );
    const byKind = data<{ artifacts: TaggedArtifact[] }>(
      await studio.call('artifact_list', { ...urls, kinds: ['whiteboard'] }),
    );
    expect(plain.artifacts).toEqual(byKind.artifacts);
    expect(plain.artifacts).toMatchObject([
      {
        id: small.id,
        projectId: small.projectId,
        folderId: small.projectId,
        tags: small.tags,
      },
    ]);
    const trimmed = data<{ artifacts: TaggedArtifact[]; nextCursor?: string }>(
      await studio.call('artifact_list', { ...urls, cursor: nextCursor }),
    );
    expect(trimmed.artifacts).toHaveLength(1);
    const [summary] = trimmed.artifacts;
    if (!summary) {
      throw new Error('Expected the large work to appear in the list.');
    }

    expect(summary).toMatchObject({
      id: large.id,
      projectId: large.projectId,
      type: 'whiteboard',
      title: large.title,
      nextTagOffset: 5,
    });
    expect(summary.tags.map(({ name }) => name)).toEqual(purposeNames.slice(0, 5));
    const args = {
      projectId: large.projectId,
      workKind: large.type,
      workId: large.id,
      pageSize: 20,
    };
    const names = summary.tags.map(({ name }) => name);
    let offset = summary.nextTagOffset;
    while (offset !== undefined) {
      const tags = data<{ tags: TaggedArtifact['tags']; nextOffset?: number }>(
        await studio.call('artifact_tag_list', { ...args, offset }),
      );
      names.push(...tags.tags.map(({ name }) => name));
      expect(names.length).toBeLessThanOrEqual(purposeNames.length);
      offset = tags.nextOffset;
    }
    expect(names).toEqual(purposeNames);
    expect(
      (await studio.call('artifact_tag_list', { ...args, projectId: 'other-project' })).isError,
    ).toBe(true);
    expect((await other.call('artifact_tag_list', args)).isError).toBe(true);
    expect(trimmed.nextCursor).toBeDefined();
    expect((await list(studio, { ...urls, cursor: trimmed.nextCursor })).artifacts).toMatchObject([
      { id: last.id },
    ]);
  } finally {
    await Promise.all([studio.close(), other.close()]);
  }
});

test('publishes project, tag, legacy purpose and directory inputs in the MCP tool schema', async () => {
  const studio = await connect();
  try {
    const { tools } = await studio.listTools();
    const requiredFields = {
      artifact_list: ['projectId', 'tagFilter', 'kinds', 'unassignedOnly', 'pageSize', 'cursor'],
      artifact_tag_list: ['projectId', 'workKind', 'workId', 'pageSize', 'offset'],
      artifact_manage: ['projectId', 'hostRef', 'tagIds', 'folderId'],
      folder_list: ['projectId', 'trashed', 'cursor'],
      folder_manage: ['action', 'projectId', 'folderId', 'recursive', 'expectedVersion', 'batchId'],
      html_page_write: [
        'action',
        'source',
        'expectedRevision',
        'projectId',
        'hostRef',
        'tagIds',
        'folderId',
      ],
      html_page_manage: ['action', 'pageId', 'projectId', 'expectedEntryVersion', 'folderId'],
      html_page_read: ['action', 'pageId', 'revision', 'cursor'],
      project_catalog: ['action', 'hostRef', 'projectId', 'includeArchived'],
      project_sync: ['hostRef'],
      purpose_manage: [
        'action',
        'projectId',
        'purposeId',
        'workKind',
        'expectedVersion',
        'commandId',
      ],
      studio_open: ['projectId'],
      tag_manage: [
        'action',
        'projectId',
        'tagId',
        'name',
        'color',
        'workId',
        'workKind',
        'expectedVersion',
        'commandId',
      ],
    };

    for (const [name, fields] of Object.entries(requiredFields)) {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema;
      expect(schema, name).toMatchObject({ type: 'object' });
      expect(Object.keys(schema?.properties ?? {}), name).toEqual(expect.arrayContaining(fields));
    }

    const projectCatalog = tools.find((tool) => tool.name === 'project_catalog');
    expect(projectCatalog?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((tool) => tool.name === 'project_sync')?.annotations).toMatchObject({
      destructiveHint: false,
      idempotentHint: true,
    });
    expect(projectCatalog?.inputSchema.properties?.action).toMatchObject({
      enum: ['list', 'resolve'],
    });
    expect(projectCatalog?.inputSchema.properties?.hostRef).toMatchObject({
      type: 'object',
      required: ['hostId', 'projectId', 'label'],
      properties: {
        hostId: { maxLength: 256 },
        projectId: { maxLength: 256 },
        label: { maxLength: 256 },
        path: { maxLength: 4096 },
      },
    });
    expect(
      tools.find((tool) => tool.name === 'purpose_manage')?.inputSchema.properties?.name,
    ).toMatchObject({
      maxLength: 200,
    });
    const tags = tools.find((tool) => tool.name === 'tag_manage');
    expect(tools.find((tool) => tool.name === 'purpose_manage')?.description).toContain(
      'tag_manage',
    );
    expect(tags?.inputSchema.required).toEqual(['action', 'projectId']);
    expect(tags?.inputSchema.properties?.action).toMatchObject({
      enum: [
        'list',
        'create',
        'update',
        'attach',
        'detach',
        'preview_retire',
        'retire',
        'undo_retire',
      ],
    });
    const listFields = tools.find((tool) => tool.name === 'artifact_list')?.inputSchema.properties;
    expect(listFields).not.toHaveProperty('purposeIds');
    expect(listFields).not.toHaveProperty('limit');
    expect(listFields?.tagFilter).toMatchObject({
      anyOf: [
        {
          additionalProperties: false,
          required: ['ids', 'match'],
          properties: { ids: { minItems: 1 }, match: { enum: ['all', 'any'] } },
        },
        {
          additionalProperties: false,
          required: ['untaggedOnly'],
          properties: { untaggedOnly: { const: true } },
        },
      ],
    });
  } finally {
    await studio.close();
  }
});

test('manages a project tag and combines tag filters for whiteboards and HTML', async () => {
  const studio = await connect();
  const guest = await connect('catalog-guest');
  const other = await connect('mcp-other-tag-owner');
  const hostRef = { hostId: 'local', projectId: 'tag-flow', label: '标签验收' };
  const title = 'PPT 标签验收';
  type Tag = { tagId: string; name: string; version: string; color: string };
  type TaggedArtifact = Artifact & { projectId: string; tags: Tag[] };
  try {
    const seed = await studio.call('artifact_manage', {
      action: 'create',
      commandId: 'tag-flow-seed',
      title,
      hostRef,
      purposeNames: ['设计原型'],
    });
    const { artifact: board } = data<{ artifact: TaggedArtifact }>(seed);
    const { projectId } = board;
    const [prototype] = board.tags;
    if (!prototype) {
      throw new Error('Expected a tag created by the legacy purposeNames field.');
    }

    expect(prototype).toMatchObject({ name: '设计原型', color: '#64748B' });
    const listing = await studio.call('tag_manage', { action: 'list', projectId });
    expect(data(listing)).toMatchObject({
      tags: [{ ...prototype, affectedWorks: 1, retired: false }],
    });
    const { page } = data<{ page: Artifact }>(
      await studio.call('html_page_manage', {
        action: 'create',
        commandId: 'tag-flow-create-html',
        title,
        source: '<p>PPT</p>',
        projectId,
        tagIds: [prototype.tagId],
      }),
    );
    const createPageTag = {
      action: 'create',
      projectId,
      name: '待评审',
      color: '#ABCDEF',
      commandId: 'tag-flow-new-tag',
      workId: page.id,
      workKind: 'html-page',
    };
    const created = await studio.call('tag_manage', createPageTag);
    const { tag: review } = data<{ tag: Tag }>(created);
    expect(data(created)).toMatchObject({
      projectId,
      created: true,
      workId: page.id,
      workKind: 'html-page',
      tag: { name: '待评审', color: '#ABCDEF' },
      tags: expect.arrayContaining([
        expect.objectContaining({ tagId: prototype.tagId, affectedWorks: 2 }),
        review,
      ]),
    });
    expect((await studio.call('tag_manage', createPageTag)).structuredContent).toEqual(
      created.structuredContent,
    );
    const tagIds = [prototype.tagId, review.tagId];
    const tagFilter = { ids: tagIds, match: 'all' };
    const find = { projectId, query: 'PPT', tagFilter };
    expect((await list(studio, find)).artifacts.map(({ id }) => id)).toEqual([page.id]);
    const findAny = { ...find, tagFilter: { ...tagFilter, match: 'any' }, pageSize: 1 };
    const first = await list(studio, findAny);
    expect(first.nextCursor).toBeTypeOf('string');
    const next = await list(studio, { ...findAny, cursor: first.nextCursor });
    expect(next.nextCursor).toBeUndefined();
    expect([...first.artifacts, ...next.artifacts].map(({ id }) => id).sort()).toEqual(
      [page.id, board.id].sort(),
    );
    expect((await list(studio, { ...find, kinds: ['whiteboard'] })).artifacts).toEqual([]);
    for (const args of [
      { tagFilter },
      { ...find, purposeIds: [prototype.tagId] },
      { ...find, tagFilter: { ...tagFilter, untaggedOnly: true } },
      { ...find, cursor: first.nextCursor },
    ]) {
      expect((await studio.call('artifact_list', args)).isError).toBe(true);
    }

    const update = {
      action: 'update',
      projectId,
      commandId: 'tag-flow-update',
      tagId: review.tagId,
      expectedVersion: review.version,
      name: '评审中',
      color: '#3C5268',
    };

    for (const client of [guest, other]) {
      expect((await client.call('tag_manage', update)).isError).toBe(true);
    }
    const saved = await studio.call('tag_manage', update);
    expect(data(saved)).toMatchObject({
      tag: { tagId: review.tagId, name: '评审中', color: '#3C5268' },
    });
    expect(
      (await studio.call('tag_manage', { ...update, commandId: 'tag-flow-stale-update' })).isError,
    ).toBe(true);
    const second = await studio.call('artifact_manage', {
      action: 'create',
      commandId: 'tag-flow-second-board',
      projectId,
      tagIds: [review.tagId],
      title: '走查白板',
    });
    expect(data(second)).toMatchObject({
      artifact: { tags: [{ tagId: review.tagId, name: '评审中', color: '#3C5268' }] },
    });
    const detached = await studio.call('tag_manage', {
      action: 'detach',
      commandId: 'tag-flow-detach',
      projectId,
      tagId: review.tagId,
      workId: page.id,
      workKind: 'html-page',
    });
    expect(data(detached)).toMatchObject({ tags: [{ tagId: prototype.tagId }] });
    expect((await list(studio, find)).artifacts).toEqual([]);
    const target = { projectId, tagId: review.tagId };
    const preview = await studio.call('tag_manage', { action: 'preview_retire', ...target });
    expect(data(preview)).toMatchObject({ affectedWorks: 1 });
    const retire = {
      action: 'retire',
      ...target,
      commandId: 'tag-flow-retire',
      expectedVersion: data<{ tag: Tag }>(preview).tag.version,
    };
    const retired = await studio.call('tag_manage', retire);
    expect(data(retired)).toMatchObject({ affectedWorks: 1, tag: { retired: true } });
    const untagged = await list(studio, { projectId, tagFilter: { untaggedOnly: true } });
    expect(untagged.artifacts).toEqual([expect.objectContaining({ title: '走查白板', tags: [] })]);
    const restored = await studio.call('tag_manage', {
      action: 'undo_retire',
      ...target,
      commandId: 'tag-flow-undo-retire',
      expectedVersion: data<{ tag: Tag }>(retired).tag.version,
    });
    expect(data(restored)).toMatchObject({ affectedWorks: 1, tag: { retired: false } });
  } finally {
    await Promise.all([studio.close(), guest.close(), other.close()]);
  }
});

test('accepts service-sized host references and purpose names at the advertised boundaries', async () => {
  const studio = await connect();
  const hostRef = {
    hostId: '主'.repeat(256),
    projectId: '项'.repeat(256),
    label: ' 项'.repeat(128),
    path: '/' + 'a'.repeat(4095),
  };
  const purpose = '用途'.repeat(100);
  try {
    const resolveHost = (ref: typeof hostRef) =>
      studio.call('project_catalog', { action: 'resolve', hostRef: ref });
    expect(data(await resolveHost(hostRef))).toMatchObject({ status: 'unbound' });
    for (const [field, value] of Object.entries({
      hostId: hostRef.hostId + '主',
      projectId: hostRef.projectId + '项',
      label: hostRef.label + '目',
      path: hostRef.path + 'a',
    })) {
      expect((await resolveHost({ ...hostRef, [field]: value })).isError).toBe(true);
    }
    for (const label of [' ', '商户\u0000端']) {
      expect((await resolveHost({ ...hostRef, label })).isError).toBe(true);
    }
    const created = await studio.call('html_page_manage', {
      action: 'create',
      commandId: 'create-with-max-project-reference',
      title: '目录边界',
      source: '<p>验收</p>',
      hostRef,
      purposeNames: [purpose],
    });
    const { page } = data<{ page: { projectId: string } }>(created);
    expect(data(await resolveHost(hostRef))).toMatchObject({
      status: 'bound',
      project: { projectId: page.projectId, hostRef, name: hostRef.label },
      purposes: [{ name: purpose }],
    });
    expect(
      (
        await studio.call('purpose_manage', {
          action: 'enable',
          projectId: page.projectId,
          commandId: 'enable-overlong-purpose',
          name: purpose + '长',
        })
      ).isError,
    ).toBe(true);
  } finally {
    await studio.close();
  }
});

test('uses the bound project for both work kinds and keeps purpose changes within that project', async () => {
  const studio = await connect();
  const guest = await connect('catalog-guest');
  const other = await connect('mcp-other-project-account');
  const hostRef = { hostId: 'workspace-host', projectId: 'merchant', label: '商户端' };
  const resolve = () => studio.call('project_catalog', { action: 'resolve', hostRef });
  const title = '结算页';
  const prototype = '设计原型';
  try {
    expect(data(await resolve())).toMatchObject({ status: 'unbound', purposes: [] });
    const creation = {
      action: 'create',
      commandId: 'first-project-board',
      title,
      hostRef,
      purposeNames: [prototype, '需求梳理'],
    };
    const boardResult = await studio.call('artifact_manage', creation);
    const { artifact: board } = data<{ artifact: Artifact & { projectId: string } }>(boardResult);
    expect((await studio.call('artifact_manage', creation)).structuredContent).toEqual(
      boardResult.structuredContent,
    );
    const { projectId } = board;
    expect(projectId).toBeTypeOf('string');
    const binding = data<{
      purposes: { name: string; purposeId: string }[];
    }>(await resolve());
    expect(binding).toMatchObject({ status: 'bound', project: { projectId, hostRef } });
    const purposeId = binding.purposes.find((purpose) => purpose.name === prototype)?.purposeId;
    expect(purposeId).toBeTypeOf('string');
    expect(data(await studio.call('tag_manage', { action: 'list', projectId }))).toMatchObject({
      tags: expect.arrayContaining([
        expect.objectContaining({ tagId: purposeId, name: prototype }),
      ]),
    });
    const renamedHost = { ...hostRef, label: '商户平台', path: '/moved/merchant' };
    expect(
      data(await studio.call('project_catalog', { action: 'resolve', hostRef: renamedHost })),
    ).toMatchObject({
      status: 'bound',
      hostMetadataChanged: true,
      project: { projectId, name: hostRef.label },
    });
    await expect(guest.call('project_sync', { hostRef: renamedHost })).resolves.toMatchObject({
      isError: true,
    });
    await expect(other.call('project_sync', { hostRef: renamedHost })).resolves.toMatchObject({
      isError: true,
    });
    expect(data(await studio.call('project_sync', { hostRef: renamedHost }))).toMatchObject({
      project: { projectId, name: renamedHost.label, hostRef: renamedHost },
    });

    const folderId = 'merchant-reviews';
    const folder = await studio.call('folder_manage', {
      action: 'create',
      folderId,
      projectId,
      name: '团队走查',
    });
    expect(data(folder)).toMatchObject({ folder: { id: folderId } });
    const html = {
      action: 'create',
      title,
      source: '<p>结算</p>',
      purposeNames: [prototype],
    };
    const ownedPage = await studio.call('html_page_manage', {
      ...html,
      projectId,
      folderId,
      commandId: 'merchant-page',
    });
    const { page } = data<{ page: Artifact }>(ownedPage);
    expect(data(ownedPage)).toMatchObject({
      page: { projectId, projectName: renamedHost.label, folderId },
    });
    const opsPage = await studio.call('html_page_manage', {
      ...html,
      hostRef: { ...hostRef, projectId: 'operations', label: '运营端' },
      commandId: 'operations-page',
    });
    const ops = data<{ page: Artifact & { projectId: string } }>(opsPage).page;
    expect(ops.projectId).toBeTypeOf('string');
    const find = { projectId, purposeIds: [purposeId], query: title, sort: 'title' };
    const first = await list(studio, { ...find, pageSize: 1 });
    expect(first.nextCursor).toBeTypeOf('string');
    const next = await list(studio, { ...find, pageSize: 1, cursor: first.nextCursor });
    expect([...first.artifacts, ...next.artifacts]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: board.id, projectId, type: 'whiteboard' }),
        expect.objectContaining({ id: page.id, projectId, type: 'html-page', folderId }),
      ]),
    );
    expect(next.nextCursor).toBeUndefined();
    expect((await list(studio, { query: title })).artifacts.map(({ id }) => id)).toEqual([
      board.id,
    ]);
    expect((await list(studio, { query: title, includeHtmlPages: true })).artifacts).toHaveLength(
      3,
    );

    for (const [name, input] of [
      ['artifact_manage', { action: 'move', boardId: board.id, projectId: ops.projectId }],
      [
        'html_page_manage',
        {
          action: 'move',
          pageId: page.id,
          commandId: 'cross-project-page-move',
          expectedEntryVersion: page.entryVersion,
          projectId: ops.projectId,
        },
      ],
    ] as const) {
      expect((await studio.call(name, input)).structuredContent).toMatchObject({
        ok: false,
        error: { code: 'CONFLICT' },
      });
    }

    expect(data(await other.call('project_catalog', { action: 'list' }))).toMatchObject({
      projects: [],
    });
    expect((await list(other, { projectId })).artifacts).toEqual([]);
    expect(
      (await guest.call('project_catalog', { action: 'list' })).structuredContent,
    ).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });

    const target = { projectId, purposeId };
    const wrongProject = await studio.call('tag_manage', {
      action: 'attach',
      projectId,
      tagId: purposeId,
      workKind: 'html-page',
      workId: ops.id,
      commandId: 'cross-project-tag',
    });
    expect(wrongProject.isError).toBe(true);
    const preview = await studio.call('purpose_manage', { ...target, action: 'preview_retire' });
    const { purpose } = data<{ purpose: { version: string } }>(preview);
    expect(data(preview)).toMatchObject({ affectedWorks: 2 });
    const retire = {
      ...target,
      action: 'retire',
      commandId: 'stop-project-prototype',
      expectedVersion: purpose.version,
    };
    const retired = await studio.call('purpose_manage', retire);
    expect(data(retired)).toMatchObject({ affectedWorks: 2, purpose: { retired: true } });
    expect((await list(studio, find)).artifacts).toEqual([]);
    const remaining = await list(studio, { projectId });
    expect(remaining.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: page.id, purposes: [] }),
        expect.objectContaining({
          id: board.id,
          purposes: [expect.objectContaining({ name: '需求梳理' })],
        }),
      ]),
    );
    expect((await list(studio, { projectId: ops.projectId })).artifacts).toMatchObject([
      { id: ops.id, purposes: [{ name: prototype, retired: false }] },
    ]);
  } finally {
    await Promise.all([studio.close(), guest.close(), other.close()]);
  }
});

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
    const created = await studio.call('html_page_write', input);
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
    const { note } = await callWhiteboard(http.address, owner, noteMethod, {
      pageId,
      revision: 0n,
      commandId: 'legacy-html-attachment',
      text: 'review',
      viewportWidth: 390,
      viewportHeight: 640,
      width: 1,
      height: 1,
      targets,
    });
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
    const update = {
      action: 'save',
      pageId,
      commandId: 'page-mcp-save',
      expectedRevision: record.revision,
      source: '<button>新版</button>',
    };
    const save = await studio.call('html_page_write', update);
    expect(save.structuredContent).toMatchObject({ ok: true, data: { revision: '1' } });
    expect((await studio.call('html_page_manage', update)).structuredContent).toEqual(
      save.structuredContent,
    );
    expect(
      (
        await studio.call('html_page_write', {
          action: 'trash',
          pageId,
          commandId: 'not-a-source-change',
          expectedEntryVersion: '1',
        })
      ).isError,
    ).toBe(true);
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

test('folder tools preserve the exact recycle batch selected from the panel', async () => {
  const studio = await connect();
  const call = panelCatalogRpc(studio);
  const methods = BoardCatalogService.method;
  const plain = 'same-batch';
  const padded = '  same-batch  ';
  const longId = 'x'.repeat(256);
  try {
    for (const [index, commandId] of [plain, padded, longId].entries()) {
      const folderId = 'identity-test-' + index;
      await call(methods.createFolder, { folderId, name: folderId });
      const { preview } = await call(methods.previewFolderDelete, { folderId });
      const { batch } = await call(methods.deleteFolder, {
        folderId,
        commandId,
        recursive: false,
        expectedVersion: preview?.version,
      });
      expect(batch?.batchId).toBe(commandId);
    }

    const { preview } = data<{ preview: { batchId: string; version: string } }>(
      await studio.call('folder_manage', { action: 'purge_preview', batchId: padded }),
    );
    expect(preview.batchId).toBe(padded);
    const removed = await studio.call('folder_manage', {
      action: 'purge',
      batchId: padded,
      expectedVersion: preview.version,
      commandId: 'clear-padded',
    });
    expect(removed.structuredContent).toMatchObject({
      ok: true,
      data: { receipt: { batchId: padded } },
    });

    const restored = await studio.call('folder_manage', {
      action: 'restore',
      batchId: longId,
      commandId: 'restore-long',
    });
    expect(restored.structuredContent).toMatchObject({
      ok: true,
      data: { folder: { id: 'identity-test-2' } },
    });
    const remaining = await call(methods.listDeletedFolders, { pageSize: 10 });
    expect(remaining.batches.map((batch) => batch.batchId)).toEqual([plain]);
  } finally {
    await studio.close();
  }
});

test('previews and purges a recycled folder through both the MCP tool and panel bridge', async () => {
  const studio = await connect();
  const guest = await connect('catalog-guest');
  const call = panelCatalogRpc(studio);
  const methods = BoardCatalogService.method;
  const folderId = 'folder-to-purge';
  try {
    await call(methods.createFolder, { folderId, name: '待清理' });
    const childId = 'child-to-purge';
    await call(methods.createFolder, {
      folderId: childId,
      parentFolderId: folderId,
      name: '子目录',
    });
    const { receipt: created } = await call(methods.createBoard, {
      title: '只允许所有者核对的白板',
      folderId: childId,
      commandId: 'mcp-create-purge-work',
    });
    expect(created?.outcome.case).toBe('created');
    const { preview: deletePreview } = await call(methods.previewFolderDelete, { folderId });
    if (!deletePreview) {
      throw new Error('Expected a folder deletion preview.');
    }

    const { batch } = await call(methods.deleteFolder, {
      folderId,
      recursive: true,
      expectedVersion: deletePreview.version,
      commandId: 'mcp-trash-folder',
    });

    if (!batch) {
      throw new Error('Expected a folder recycle batch.');
    }

    const { batchId } = batch;
    expect(
      (await guest.call('folder_manage', { action: 'purge_preview', batchId })).structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });

    const { preview } = data<{ preview: { batchId: string; version: string } }>(
      await studio.call('folder_manage', { action: 'purge_preview', batchId }),
    );

    const counts = { folders: 1, boards: 1, htmlPages: 0, workbooks: 0 };
    expect(preview).toEqual({
      batchId,
      counts,
      version: expect.any(String),
      works: [{ title: '只允许所有者核对的白板', kind: 'whiteboard', folderPath: ['子目录'] }],
    });
    const { preview: panelPreview } = await call(methods.previewFolderPurge, { batchId });
    expect(panelPreview).toMatchObject({ batchId, counts, version: preview.version });
    expect(panelPreview?.works).toMatchObject([
      { title: '只允许所有者核对的白板', folderPath: ['子目录'] },
    ]);

    const input = { batchId, expectedVersion: preview.version, commandId: 'mcp-purge-folder' };
    expect(
      (await guest.call('folder_manage', { action: 'purge', ...input })).structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(
      (
        await studio.call('folder_manage', {
          action: 'purge',
          batchId,
          commandId: input.commandId,
        })
      ).structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    expect(
      (
        await catalogPanelRequest(studio, methods.purgeFolder, {
          ...input,
          expectedVersion: 'stale',
        })
      ).status,
    ).toBe(409);

    const result = await studio.call('folder_manage', { action: 'purge', ...input });
    const receipt = { batchId, counts };
    expect(result.structuredContent).toMatchObject({
      ok: true,
      data: { receipt },
    });
    expect(await call(methods.purgeFolder, input)).toMatchObject({ receipt });
    expect((await call(methods.listDeletedFolders, { pageSize: 10 })).batches).toEqual([]);
  } finally {
    await Promise.all([studio.close(), guest.close()]);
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

test('continues a catalog query that filters by many project purposes', async () => {
  const studio = await connect();
  const hostRef = { hostId: 'workspace-host', projectId: 'catalog-purposes', label: '设计资料' };
  const selectedPurpose = '设计原型';
  const otherPurposes = Array.from({ length: 119 }, (_, index) => `其他用途-${index}`);
  try {
    const result = await studio.call('artifact_manage', {
      action: 'create',
      commandId: 'other-work',
      title: '内部目录',
      hostRef,
      purposeNames: otherPurposes,
    });
    const { artifact } = data<{ artifact: { projectId: string } }>(result);
    const { projectId } = artifact;
    for (const suffix of ['A', 'B']) {
      await manage(studio, {
        action: 'create',
        commandId: `create-drawing-${suffix}`,
        title: `草图 ${suffix}`,
        projectId,
        purposeNames: [selectedPurpose],
      });
    }

    const { purposes } = data<{ purposes: { purposeId: string }[] }>(
      await studio.call('project_catalog', { action: 'resolve', projectId }),
    );
    const purposeIds = purposes.map(({ purposeId }) => purposeId);
    expect(purposeIds).toHaveLength(120);
    const scope = { projectId, purposeIds, query: '草图', sort: 'title', pageSize: 1 };
    const first = await list(studio, scope);
    expect(first.artifacts.map(({ title }) => title)).toEqual(['草图 A']);
    expect(first.nextCursor).toBeTypeOf('string');
    const second = await list(studio, {
      ...scope,
      purposeIds: purposeIds.toReversed(),
      cursor: first.nextCursor,
    });
    expect(second.artifacts.map(({ title }) => title)).toEqual(['草图 B']);
    expect(second.nextCursor).toBeUndefined();
    expect(
      (
        await studio.call('artifact_list', {
          ...scope,
          purposeIds: purposeIds.slice(1),
          cursor: first.nextCursor,
        })
      ).isError,
    ).toBe(true);
  } finally {
    await studio.close();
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
