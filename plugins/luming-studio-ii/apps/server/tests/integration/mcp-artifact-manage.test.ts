import { create as protobuf } from '@bufbuild/protobuf';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { FeedbackService } from '@codexworkbench/luming-studio-ii-contracts/feedback/service';
import { BoardEditService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import { TextPayloadSchema } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/payload';
import {
  BoardExportFormat,
  WhiteboardService,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer, type LocalRequest } from '../../src/entrypoints/mcp/index.js';
import { actorHeader, callWhiteboard } from '../support/whiteboard-client.js';
import { mainBoardId, viewerId } from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const creationAuthorHeader = 'x-test-agent-creation-author';
const http = useWhiteboardTestServer((request) => {
  const id = request.headers[actorHeader];
  const creationAuthorId = request.headers[creationAuthorHeader];
  if (typeof id === 'string') {
    return typeof creationAuthorId === 'string' ? { id, kind: 'agent', creationAuthorId } : { id };
  }
});
const owner = 'catalog-model-owner';

type Options = Parameters<typeof createStudioMcpServer>[0];

interface FixtureOptions {
  readonly actor?: string;
  readonly agentIdentity?: string;
  readonly loseCreateResponse?: boolean;
  readonly loseAssetResponse?: boolean;
  readonly readArchiveFile?: Options['readArchiveFile'];
  readonly readAssetFile?: Options['readAssetFile'];
}

interface ModelBoard {
  readonly id: string;
  readonly title: string;
  readonly entryVersion: string;
}

interface ModelAsset {
  readonly assetId: string;
}

async function fixture({
  actor = owner,
  agentIdentity,
  loseCreateResponse,
  loseAssetResponse,
  readArchiveFile,
  readAssetFile,
}: FixtureOptions = {}) {
  let counter = 0;
  let responseLost = false;
  const requests: LocalRequest[] = [];
  async function dispatch(request: LocalRequest, signal: AbortSignal, authorId?: string) {
    requests.push(request);
    const headers = new Headers({ [actorHeader]: actor });
    if (request.mediaType) {
      headers.set('content-type', request.mediaType);
    }
    if (request.commandId) {
      headers.set('x-studio-command-id', request.commandId);
    }
    if (authorId) {
      headers.set(creationAuthorHeader, authorId);
    }
    const response = await fetch(new URL(request.route, http.address), {
      method: request.method,
      headers,
      body: request.body instanceof Uint8Array ? Buffer.from(request.body) : request.body,
      signal,
    });

    const loseResponse =
      (loseCreateResponse && request.route.endsWith('/CreateBoard')) ||
      (loseAssetResponse && request.route.endsWith('/ImportBoardAsset'));

    if (loseResponse && !responseLost) {
      responseLost = true;
      await response.body?.cancel();

      return new Response(null, { status: 503 });
    }

    return response;
  }

  const server = createStudioMcpServer({
    html: '<html></html>',
    pluginVersion: '1.0.0',
    now: () => 0,
    allocateId: () => (agentIdentity ?? 'manage-test-allocation-') + ++counter,
    createFile: () => Promise.reject(new Error('Unexpected file spool.')),
    readArchiveFile,
    readAssetFile,
    dispatch,
    dispatchAgentCreateBoard: agentIdentity
      ? (agentId, request, signal) => dispatch(request, signal, agentId)
      : undefined,
    onError() {},
  });
  const client = new Client({ name: 'manage-acceptance', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    requests,
    call: (input: Record<string, unknown>) =>
      client.callTool({ name: 'artifact_manage', arguments: input }),
    async close() {
      await client.close();
      await server.close();
    },
  };
}

type ManageFixture = Awaited<ReturnType<typeof fixture>>;

function board(result: Awaited<ReturnType<ManageFixture['call']>>): ModelBoard {
  const frame = result.structuredContent as { data?: { artifact?: ModelBoard } } | undefined;
  const data = frame?.data;
  if (!data?.artifact) {
    throw new Error('Expected an artifact in the management receipt');
  }

  return data.artifact;
}

function create(client: ManageFixture, commandId: string, title: string) {
  return client.call({ action: 'create', commandId, title });
}

function replaceEntry(
  client: ManageFixture,
  current: ModelBoard,
  action: 'rename' | 'pin' | 'trash' | 'restore',
  details: Record<string, unknown> = {},
) {
  return client.call({
    action,
    commandId: action + '-' + current.entryVersion,
    artifactId: current.id,
    expectedEntryVersion: current.entryVersion,
    ...details,
  });
}

test('records MCP creation authors in revision zero without changing owner receipts', async () => {
  const creator = await fixture({ agentIdentity: 'creation-test-agent-' });
  const retryingAgent = await fixture({ agentIdentity: 'reconnected-agent-' });
  const local = await fixture();
  try {
    const forged = await creator.call({
      action: 'create',
      commandId: 'forged-creator',
      title: '伪造创建者',
      agentId: 'agent-forged',
    });
    expect(forged.isError).toBe(true);
    expect(creator.requests).toHaveLength(0);

    const created = board(await create(creator, 'create-authored-board', 'Agent 架构设计'));
    const receipt = await local.call({ action: 'receipt', commandId: 'create-authored-board' });
    expect(board(receipt)).toEqual(created);
    expect(board(await create(retryingAgent, 'create-authored-board', 'Agent 架构设计'))).toEqual(
      created,
    );

    await http.restart();
    const history = await local.client.callTool({
      name: 'artifact_read',
      arguments: { mode: 'history', boardId: created.id },
    });
    expect(history.structuredContent).toMatchObject({
      ok: true,
      data: {
        history: [
          {
            revision: '0',
            actorId: 'agent-creation-test-agent-1',
            actorKind: 'agent',
          },
        ],
      },
    });
  } finally {
    await local.close();
    await retryingAgent.close();
    await creator.close();
  }
});

function boardTool(client: ManageFixture, name: string, args: Record<string, unknown>) {
  return client.client
    .callTool({ name, arguments: args })
    .then(({ structuredContent }) => structuredContent);
}

async function migrationFolder(client: ManageFixture, folderId: string) {
  const created = await boardTool(client, 'folder_manage', {
    action: 'create',
    folderId,
    name: '原有归档',
  });
  expect(created).toMatchObject({ ok: true, data: { folder: { id: folderId } } });
}

async function addMigrationBoardContent(boardId: string) {
  const objectId = 'original-text';
  const { receipt } = await callWhiteboard(
    http.address,
    owner,
    BoardEditService.method.editBoardGeometry,
    {
      boardId,
      commandId: 'write-before-moving',
      operation: {
        case: 'create',
        value: {
          object: {
            objectId,
            kind: 'text',
            label: '原有内容',
            geometry: { x: 10, y: 15, width: 200, height: 85 },
          },
          initialPayload: {
            body: { case: 'text', value: protobuf(TextPayloadSchema, { text: '原有内容' }) },
          },
        },
      },
    },
  );
  expect(receipt?.outcome).toMatchObject({ case: 'applied', value: { boardRevision: 1n } });
  const { receipt: feedback } = await callWhiteboard(
    http.address,
    owner,
    FeedbackService.method.applyFeedback,
    {
      boardId,
      commandId: 'comment-before-moving',
      operation: {
        case: 'create',
        value: {
          text: '保留这条原有备注。',
          anchor: { target: { case: 'boardPoint', value: { x: 20, y: 30 } } },
        },
      },
    },
  );
  assert.equal(feedback?.outcome.case, 'applied');

  return { objectId, feedbackId: feedback.outcome.value.threadId };
}

function migrationBoard(client: ManageFixture, folderId: string, commandId: string, title: string) {
  return client.call({ action: 'create', commandId, title, folderId }).then(board);
}

test('moves existing boards into one host project and preserves saved content, history and notes', async () => {
  const client = await fixture();
  const folderId = 'old-work-archive';
  const hostRef = { hostId: 'codex-fixture', projectId: 'new-project', label: '准备发布' };
  const resolve = () => boardTool(client, 'project_catalog', { action: 'resolve', hostRef });
  try {
    await migrationFolder(client, folderId);
    const first = await migrationBoard(client, folderId, 'create-release', '发布白板');
    const second = await migrationBoard(client, folderId, 'create-review', '验收白板');
    const { objectId, feedbackId } = await addMigrationBoardContent(first.id);
    const read = async () =>
      Promise.all([
        boardTool(client, 'artifact_read', { mode: 'history', boardId: first.id }),
        boardTool(client, 'artifact_read', {
          mode: 'objects',
          boardId: first.id,
          ids: [objectId],
          atRevision: '1',
        }),
        callWhiteboard(http.address, owner, FeedbackService.method.getThread, {
          boardId: first.id,
          threadId: feedbackId,
        }),
      ]);
    const original = await read();
    for (const result of [original[0], original[1]]) {
      expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
    }
    expect(original[0]).toMatchObject({
      data: {
        history: [{ revision: '1', actorId: owner, kind: 'GEOMETRY' }, { revision: '0' }],
      },
    });
    expect(original[1]).toMatchObject({
      data: { items: [{ id: objectId, payload: { text: { text: '原有内容' } } }] },
    });
    expect(original[2]).toMatchObject({ thread: { threadId: feedbackId } });
    expect(await resolve()).toMatchObject({ ok: true, data: { status: 'unbound' } });
    const oldFolder = () => boardTool(client, 'folder_list', { folderId });
    expect(await oldFolder()).toMatchObject({
      data: {
        items: expect.arrayContaining([
          expect.objectContaining({ id: first.id }),
          expect.objectContaining({ id: second.id }),
        ]),
      },
    });

    const move = { action: 'move', boardId: first.id, hostRef };
    const migrated = (await client.call(move)).structuredContent;
    expect(migrated).toMatchObject({
      ok: true,
      data: { boardId: first.id, projectId: expect.any(String), folderId: expect.any(String) },
    });
    const destination = (migrated as { data?: { projectId: string; folderId: string } } | undefined)
      ?.data;
    assert.ok(destination);
    const { projectId, folderId: destinationId } = destination;
    expect((await client.call(move)).structuredContent).toEqual(migrated);
    expect((await client.call({ ...move, boardId: second.id })).structuredContent).toMatchObject({
      ok: true,
      data: { boardId: second.id, projectId, folderId: destinationId },
    });
    expect(await resolve()).toMatchObject({
      ok: true,
      data: { status: 'bound', project: { projectId, hostRef } },
    });
    expect(await boardTool(client, 'project_catalog', { action: 'list' })).toMatchObject({
      data: { projects: [{ projectId, hostRef }] },
    });
    expect(await boardTool(client, 'artifact_list', { projectId })).toMatchObject({
      data: {
        artifacts: expect.arrayContaining([
          expect.objectContaining({
            id: first.id,
            title: first.title,
            projectId,
            folderId: destinationId,
          }),
          expect.objectContaining({
            id: second.id,
            title: second.title,
            projectId,
            folderId: destinationId,
          }),
        ]),
      },
    });
    const projectContents = await boardTool(client, 'folder_list', {
      projectId,
      folderId: destinationId,
    });
    expect(projectContents).toMatchObject({
      data: {
        items: expect.arrayContaining([
          expect.objectContaining({ id: first.id }),
          expect.objectContaining({ id: second.id }),
        ]),
      },
    });
    expect(projectContents).toHaveProperty('data.items.length', 2);
    expect(await oldFolder()).toMatchObject({ data: { items: [] } });
    expect(await read()).toEqual(original);

    const subfolderId = 'project-review-folder';
    expect(
      await boardTool(client, 'folder_manage', {
        action: 'create',
        folderId: subfolderId,
        projectId,
        name: '评审材料',
      }),
    ).toMatchObject({ ok: true, data: { folder: { id: subfolderId } } });
    const subfolder = (
      await client.call({ action: 'move', boardId: second.id, hostRef, folderId: subfolderId })
    ).structuredContent;
    expect(subfolder, JSON.stringify(subfolder)).toMatchObject({
      ok: true,
      data: { boardId: second.id, folderId: subfolderId, projectId },
    });
    const intoProject = (await client.call({ action: 'move', boardId: second.id, projectId }))
      .structuredContent;
    expect(intoProject, JSON.stringify(intoProject)).toMatchObject({
      ok: true,
      data: { boardId: second.id, folderId: destinationId, projectId },
    });
  } finally {
    await client.close();
  }
});

test('rejects failing host project moves without binding a destination or moving the original', async () => {
  const client = await fixture();
  const folderId = 'ordinary-folder';
  const hostRef = {
    hostId: 'codex-fixture',
    projectId: 'invalid-moves-project',
    label: '未建档项目',
  };

  try {
    await migrationFolder(client, folderId);
    const original = await migrationBoard(client, folderId, 'create-preserved', '不能丢的白板');
    const request = { action: 'move', boardId: original.id, hostRef };
    const rejected = [
      { ...request, hostRef: { ...hostRef, label: ' ' } },
      { ...request, projectId: 'wrong-project' },
      { ...request, folderId: 'missing-destination-folder' },
      { ...request, folderId },
      { ...request, boardId: 'missing-source-board' },
      { ...request, boardId: mainBoardId },
    ];

    for (const args of rejected) {
      const move = await client.call(args);
      expect(move.isError, JSON.stringify(args)).toBe(true);
      const lookup = await boardTool(client, 'project_catalog', { action: 'resolve', hostRef });
      expect(lookup).toMatchObject({ ok: true, data: { status: 'unbound' } });
      expect(await boardTool(client, 'folder_list', { folderId })).toMatchObject({
        ok: true,
        data: { items: [{ id: original.id, name: original.title }] },
      });
    }
    expect(await boardTool(client, 'project_catalog', { action: 'list' })).toMatchObject({
      data: { projects: [] },
    });
    const currentHost = { ...hostRef, projectId: 'existing-migration-project', label: '所属项目' };
    const owned = board(
      await client.call({
        action: 'create',
        commandId: 'create-in-existing-project',
        title: '已归属白板',
        hostRef: currentHost,
      }),
    );
    expect((await client.call({ ...request, boardId: owned.id })).structuredContent).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' },
    });
    expect(
      await boardTool(client, 'project_catalog', { action: 'resolve', hostRef }),
    ).toMatchObject({
      ok: true,
      data: { status: 'unbound' },
    });
    expect(await boardTool(client, 'project_catalog', { action: 'list' })).toMatchObject({
      data: { projects: [{ hostRef: currentHost }] },
    });
  } finally {
    await client.close();
  }
});

test('exposes catalog lifecycle with stable receipts, optimistic versions, and batch purge results', async () => {
  const client = await fixture();
  try {
    const { tools } = await client.client.listTools();
    expect(tools.find(({ name }) => name === 'artifact_manage')?._meta).toEqual({
      ui: { visibility: ['model'] },
    });
    const source = board(await create(client, 'create-one', '作品甲'));
    expect(
      board(await client.call({ action: 'create', operationId: 'create-one', title: '作品甲' })),
    ).toEqual(source);
    expect((await create(client, 'create-one', '误复用')).structuredContent).toMatchObject({
      ok: false,
      error: { code: 'COMMAND_ID_REUSE' },
    });

    const duplicate = board(
      await client.call({
        action: 'duplicate',
        commandId: 'copy-one',
        boardId: source.id,
      }),
    );
    expect(duplicate.id).not.toBe(source.id);
    expect(duplicate.title).toContain('作品甲');
    const renamed = board(await replaceEntry(client, source, 'rename', { title: '新的标题' }));
    expect(
      (await replaceEntry(client, source, 'pin', { pinned: true })).structuredContent,
    ).toMatchObject({
      ok: false,
      error: { code: 'ENTRY_VERSION_CHANGED' },
    });
    const pinned = await replaceEntry(client, renamed, 'pin', { pinned: true });
    expect(pinned.structuredContent).toMatchObject({ data: { artifact: { pinned: true } } });
    const trashed = board(await replaceEntry(client, board(pinned), 'trash'));
    const restored = board(await replaceEntry(client, trashed, 'restore'));
    const again = board(await replaceEntry(client, restored, 'trash'));

    const purge = {
      action: 'purge',
      commandId: 'purge-mixed',
      artifactIds: [again.id, duplicate.id],
      expectedEntryVersions: {
        [again.id]: again.entryVersion,
        [duplicate.id]: duplicate.entryVersion,
      },
    };
    const deleted = await client.call(purge);
    expect(deleted.structuredContent).toMatchObject({
      ok: true,
      data: {
        deletedIds: [again.id],
        failures: [{ artifactId: duplicate.id, code: 'STATE_CHANGED' }],
      },
    });
    const receipt = await client.call({ action: 'receipt', commandId: 'purge-mixed' });
    expect(receipt.structuredContent).toEqual(deleted.structuredContent);
    expect((await client.call(purge)).structuredContent).toEqual(deleted.structuredContent);
  } finally {
    await client.close();
  }
});

test('keeps an ambiguous transport error tied to the original command and can read its receipt', async () => {
  const client = await fixture({ loseCreateResponse: true });
  try {
    const dropped = await create(client, 'unknown-save', '恢复回执');
    expect(dropped.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'COMMIT_RESULT_UNKNOWN' },
      data: { commandId: 'unknown-save', receiptKind: 'catalog' },
    });
    const saved = board(await client.call({ action: 'receipt', commandId: 'unknown-save' }));
    expect(board(await create(client, 'unknown-save', '恢复回执'))).toEqual(saved);
  } finally {
    await client.close();
  }
});

test('does not write for invalid purge inputs or an unauthorized member', async () => {
  const client = await fixture({ actor: viewerId });
  try {
    const invalid = await client.call({
      action: 'purge',
      commandId: 'invalid-batch',
      artifactIds: ['only', 'only'],
      expectedEntryVersions: { only: 0 },
    });
    expect(invalid.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
    expect(client.requests).toHaveLength(0);
    const denied = await client.call({
      action: 'rename',
      commandId: 'viewer-write',
      artifactId: mainBoardId,
      expectedEntryVersion: 0,
      title: '不可修改',
    });
    expect(denied.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
  } finally {
    await client.close();
  }
});

test('uploads an explicitly picked backup through the archive route and reads the matching archive receipt', async () => {
  const inputs: string[] = [];
  let archive = new Uint8Array();
  const client = await fixture({
    readArchiveFile(path) {
      inputs.push(path);

      return Promise.resolve(archive);
    },
  });

  try {
    const existing = board(await create(client, 'import-source', '导出样本'));
    const { result } = await callWhiteboard(
      http.address,
      owner,
      WhiteboardService.method.exportBoard,
      {
        boardId: existing.id,
        expectedRevision: 0n,
        format: BoardExportFormat.ZIP,
        scope: { case: 'whole', value: {} },
      },
    );

    if (result.case !== 'file') {
      throw new Error('The archive export did not return a file.');
    }

    archive = new Uint8Array(result.value.content);

    const imported = await client.call({
      action: 'import',
      commandId: 'import-one',
      archivePath: 'C:/user/whiteboard.studio.zip',
    });
    expect(board(imported).id).not.toBe(existing.id);
    expect(inputs).toEqual(['C:/user/whiteboard.studio.zip']);
    expect(client.requests.at(-1)).toMatchObject({
      route: expect.stringMatching(/\/ImportBoardArchive$/u),
      mediaType: 'application/zip',
      commandId: 'import-one',
    });
    const receipt = await client.call({
      action: 'receipt',
      commandId: 'import-one',
      receiptKind: 'archive',
    });
    expect(receipt.structuredContent).toEqual(imported.structuredContent);
  } finally {
    await client.close();
  }
});

test('advertises separate board and asset actions while keeping the catalog receipt fields', async () => {
  const connection = await fixture();
  try {
    const { tools } = await connection.client.listTools();
    const properties = (name: string) =>
      tools.find((tool) => tool.name === name)?.inputSchema.properties;
    const manage = properties('artifact_manage');
    expect(manage?.action).toMatchObject({
      enum: [
        'create',
        'move',
        'duplicate',
        'rename',
        'pin',
        'trash',
        'restore',
        'purge',
        'receipt',
        'import',
      ],
    });
    expect(manage).toMatchObject({
      commandId: { type: 'string' },
      expectedEntryVersion: expect.any(Object),
      expectedEntryVersions: expect.any(Object),
      receiptKind: { enum: ['catalog', 'archive'] },
      archivePath: { type: 'string' },
    });

    for (const key of [
      'assetPath',
      'assetId',
      'assetCursor',
      'assetLimit',
      'entryVersion',
      'purposeNames',
    ]) {
      expect(manage).not.toHaveProperty(key);
    }
    for (const name of [
      'artifact_manage',
      'artifact_export',
      'artifact_share',
      'artifact_assets',
    ]) {
      expect(properties(name)).toHaveProperty('boardId');
      expect(properties(name)).not.toHaveProperty('artifactId');
      expect(properties(name)).not.toHaveProperty('operationId');
    }
    const assets = tools.find((tool) => tool.name === 'artifact_assets');
    expect(assets?.inputSchema.required).toEqual(expect.arrayContaining(['action', 'boardId']));
    expect(assets?.inputSchema.properties).toMatchObject({
      action: { enum: ['list', 'import', 'delete'] },
      assetPath: { type: 'string' },
      commandId: { type: 'string' },
      assetId: { type: 'string' },
      assetCursor: { type: 'string' },
      assetLimit: { maximum: 100 },
    });
    expect(assets?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  } finally {
    await connection.close();
  }
});

test('rejects invalid or mixed asset commands before reading a file or sending a request', async () => {
  const paths: string[] = [];
  const client = await fixture({
    readAssetFile(path) {
      paths.push(path);
      return Promise.resolve(new Uint8Array(1));
    },
  });

  try {
    for (const input of [
      { action: 'list', assetId: 'unexpected' },
      { action: 'delete' },
      { action: 'delete', assetId: 'asset', assetLimit: 1 },
      { action: 'import', assetPath: 'image.png' },
      { action: 'import', commandId: 'archive', archivePath: 'backup.zip' },
      { action: 'asset-list' },
      { action: 'trash', commandId: 'board', expectedEntryVersion: '1' },
    ]) {
      const result = await client.client.callTool({
        name: 'artifact_assets',
        arguments: { boardId: 'board', ...input },
      });
      expect(result.isError).toBe(true);
    }
    expect(paths).toEqual([]);
    expect(client.requests).toEqual([]);
  } finally {
    await client.close();
  }
});

test.each(['artifact_assets', 'artifact_manage'])(
  'recovers an ambiguous import via %s and shares assets across both tools',
  async (name) => {
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9Efp8AAAAASUVORK5CYII=',
      'base64',
    );
    const paths: string[] = [];
    const client = await fixture({
      loseAssetResponse: true,
      readAssetFile(path) {
        paths.push(path);

        return Promise.resolve(bytes);
      },
    });

    try {
      const created = board(await create(client, 'assets-board', '素材样例'));
      const command = {
        action: 'asset-import',
        boardId: created.id,
        commandId: 'asset-one',
        assetPath: 'C:/user/artwork.png',
      };
      const assets = (input: Record<string, unknown>) =>
        client.client.callTool({
          name: 'artifact_assets',
          arguments: { boardId: created.id, ...input },
        });
      const legacy = name === 'artifact_manage';
      const request = legacy ? command : { ...command, action: 'import' };
      const submit = () => client.client.callTool({ name, arguments: request });
      expect((await submit()).structuredContent).toMatchObject({
        ok: false,
        error: { code: 'COMMIT_RESULT_UNKNOWN' },
        data: { action: request.action, commandId: request.commandId },
      });
      const imported = await submit();
      const frame = imported.structuredContent as { data?: { asset?: ModelAsset } } | undefined;
      const assetId = frame?.data?.asset?.assetId;
      expect(assetId).toBeTruthy();
      const replay = legacy
        ? await assets({ ...command, action: 'import' })
        : await client.call(command);
      expect(replay.structuredContent).toEqual(imported.structuredContent);
      const listing = await client.call({ action: 'asset-list', artifactId: created.id });
      expect((await assets({ action: 'list', assetLimit: 10 })).structuredContent).toEqual(
        listing.structuredContent,
      );
      expect(listing.structuredContent).toMatchObject({
        ok: true,
        data: { assets: [{ assetId, mediaType: 'image/png', byteLength: bytes.byteLength }] },
      });
      expect(paths).toEqual([command.assetPath, command.assetPath, command.assetPath]);

      const remove = { action: 'asset-delete', boardId: created.id, assetId };
      const removed = legacy
        ? await client.call(remove)
        : await assets({ action: 'delete', assetId });
      expect(removed.structuredContent).toMatchObject({
        ok: true,
        data: { status: 'removed', assetId },
      });
      const retry = legacy
        ? await assets({ action: 'delete', assetId })
        : await client.call(remove);
      expect(retry.structuredContent).toEqual(removed.structuredContent);
      expect(
        (await client.call({ action: 'asset-list', artifactId: created.id })).structuredContent,
      ).toMatchObject({ ok: true, data: { assets: [] } });
    } finally {
      await client.close();
    }
  },
);
