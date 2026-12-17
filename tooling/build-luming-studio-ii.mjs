import assert from 'node:assert/strict';
import {
  appendFile,
  cp,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pluginRoot = fileURLToPath(new URL('../plugins/luming-studio-ii/', import.meta.url));
const serverRoot = join(pluginRoot, 'apps', 'server');
const webRoot = join(pluginRoot, 'apps', 'web');
const runtime = join(pluginRoot, 'runtime');
const requireServer = createRequire(join(serverRoot, 'package.json'));
const requireWeb = createRequire(join(webRoot, 'package.json'));
const { build: bundle } = await import(pathToFileURL(requireWeb.resolve('esbuild')).href);
const { build: viteBuild } = await import(pathToFileURL(requireWeb.resolve('vite')).href);
const manifest = requireServer(join(pluginRoot, 'plugin.json'));
const { version } = manifest;
assert.equal(requireServer(join(pluginRoot, 'package.json')).version, version);

async function normalizeWebScripts(webPath) {
  const emitted = await readdir(webPath, { recursive: true, withFileTypes: true });
  const scripts = emitted.filter((entry) => entry.isFile() && entry.name.endsWith('.js'));
  await Promise.all(
    scripts.map(async ({ parentPath, name }) => {
      const path = join(parentPath, name);
      const content = await readFile(path);
      if (content.at(-1) !== 10) {
        await appendFile(path, '\n');
      }
    }),
  );
}

async function buildRuntime() {
  await mkdir(runtime, { recursive: true });
  const runtimePath = await realpath(runtime);
  assert.equal(dirname(runtimePath), await realpath(pluginRoot));
  assert.equal(basename(runtimePath), 'runtime');
  await mkdir(join(runtimePath, 'web'), { recursive: true });
  const webPath = await realpath(join(runtimePath, 'web'));
  assert.equal(dirname(webPath), runtimePath);
  assert.equal(basename(webPath), 'web');

  const nodeOptions = {
    absWorkingDir: serverRoot,
    outdir: runtimePath,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    banner: {
      js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
    },
  };
  await bundle({
    ...nodeOptions,
    entryPoints: {
      server: 'src/bootstrap/mcp-main.ts',
      backend: 'src/bootstrap/main.ts',
    },
    splitting: true,
    chunkNames: 'shared',
  });
  await bundle({
    ...nodeOptions,
    entryPoints: {
      'svg-preview-worker': 'src/bootstrap/svg-preview-worker.ts',
      'workbook-export-worker': 'src/bootstrap/workbook-export-worker.ts',
    },
  });
  await copyFile(
    requireServer.resolve('@resvg/resvg-wasm/index_bg.wasm'),
    join(runtimePath, 'resvg.wasm'),
  );
  await viteBuild({ root: webRoot, mode: 'mcp', logLevel: 'error' });
  await writeFile(
    join(runtimePath, 'app.html'),
    await readFile(join(webRoot, 'dist', 'mcp', 'mcp.html')),
  );
  await viteBuild({
    root: webRoot,
    mode: 'whiteboard',
    logLevel: 'error',
    build: { outDir: webPath, emptyOutDir: true },
  });
  await normalizeWebScripts(webPath);
}

function decodeFrame(result, key) {
  assert.notEqual(result.isError, true);
  assert.equal(result.structuredContent?.ok, true);
  assert.equal(result.content.length, 0);
  const frame = result._meta?.[key];
  assert.ok(frame);

  return frame;
}

async function privateHttpStatus(service, token, method, body, instanceId = service.instanceId) {
  const endpoint = new URL('/' + method.parent.typeName + '/' + method.name, service.origin);
  assert.equal(endpoint.hostname, '127.0.0.1');
  const headers = new Headers({
    authorization: 'Bearer ' + token,
    'content-type': 'application/protobuf',
  });

  if (instanceId) {
    headers.set('x-studio-runtime-instance', instanceId);
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    body,
    headers,
    signal: AbortSignal.timeout(5000),
  });
  await response.body?.cancel();

  return response.status;
}

async function verifyAppTools(client) {
  const tools = [];
  let cursor;
  do {
    const page = await client.listTools({ cursor });
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  const expectedTools = [
    'artifact_activity',
    'artifact_apply',
    'artifact_assets',
    'artifact_context',
    'artifact_export',
    'artifact_feedback',
    'artifact_list',
    'artifact_manage',
    'artifact_proposal',
    'artifact_read',
    'artifact_receipt',
    'artifact_share',
    'artifact_suggest',
    'artifact_tag_list',
    'document_read',
    'document_write',
    'folder_list',
    'folder_manage',
    'html_page_manage',
    'html_page_read',
    'html_page_write',
    'project_catalog',
    'project_sync',
    'purpose_manage',
    'studio_app_request',
    'studio_mentions',
    'studio_open',
    'tag_manage',
    'workbook_batch',
    'workbook_export',
    'workbook_manage',
    'workbook_read',
    'workbook_write',
  ];
  assert.deepEqual(tools.map(({ name }) => name).sort(), expectedTools);
  const schema = (name) => tools.find((tool) => tool.name === name).inputSchema;
  assert.deepEqual(schema('artifact_receipt'), schema('artifact_apply'));
  assert.equal(schema('artifact_activity').properties.activeObjectIds.maxItems, 24);
  assert.deepEqual(schema('html_page_write').properties.action.enum, ['create', 'save']);
  const scenarioExclusions = {
    artifact_read: ['operations', 'commandId', 'generation', 'taskId'],
    artifact_manage: ['assetId', 'assetPath'],
    artifact_feedback: ['proposalId', 'optionId'],
    html_page_manage: ['source', 'expectedRevision'],
    workbook_manage: ['edits', 'cells'],
    workbook_write: ['edits', 'sheets'],
  };

  for (const [name, fields] of Object.entries(scenarioExclusions)) {
    for (const field of fields) {
      assert.ok(
        !Object.hasOwn(schema(name).properties, field),
        `${name} leaked ${field} into discovery.`,
      );
    }
  }
  const projectInputs = {
    artifact_context: [
      'boardId',
      'workbookId',
      'sheetId',
      'address',
      'documentId',
      'sectionId',
      'blockIds',
      'revision',
    ],
    artifact_list: ['projectId', 'tagFilter', 'kinds'],
    artifact_tag_list: ['projectId', 'workKind', 'workId', 'pageSize', 'offset'],
    artifact_manage: ['projectId', 'hostRef', 'tagIds'],
    artifact_assets: ['action', 'boardId', 'assetId', 'assetPath'],
    artifact_proposal: ['action', 'boardId', 'proposalId', 'optionId'],
    artifact_receipt: ['boardId', 'taskId', 'generation', 'commandId', 'operations'],
    document_read: ['action', 'documentId', 'revision'],
    document_write: ['action', 'title', 'blocks', 'expectedRevision', 'commandId'],
    studio_mentions: ['query'],
    folder_list: ['projectId', 'trashed', 'cursor', 'includeWorkbooks'],
    folder_manage: ['action', 'projectId', 'recursive', 'expectedVersion', 'batchId'],
    html_page_manage: ['action', 'pageId', 'expectedEntryVersion', 'folderId'],
    html_page_write: ['action', 'projectId', 'hostRef', 'tagIds', 'source', 'expectedRevision'],
    html_page_read: ['action', 'pageId', 'revision'],
    workbook_export: ['workbookId', 'revision', 'format'],
    workbook_manage: [
      'action',
      'projectId',
      'folderId',
      'workbookId',
      'sheets',
      'expectedRevision',
    ],
    workbook_write: ['workbookId', 'sheetId', 'expectedRevision', 'cells', 'address', 'values'],
    workbook_batch: ['workbookId', 'expectedRevision', 'edits'],
    workbook_read: ['action', 'workbookId', 'sheetId', 'revision', 'rowOffset', 'columnOffset'],
    project_catalog: ['action', 'projectId', 'hostRef'],
    project_sync: ['hostRef'],
    purpose_manage: ['action', 'projectId', 'purposeId', 'expectedVersion'],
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

  for (const [name, fields] of Object.entries(projectInputs)) {
    const properties = tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {};
    for (const field of fields) {
      assert.ok(Object.hasOwn(properties, field), `MCP tool ${name} does not advertise ${field}.`);
    }
  }
  const openTool = tools.find(({ name }) => name === 'studio_open');
  const requestTool = tools.find(({ name }) => name === 'studio_app_request');
  assert.deepEqual(openTool?._meta?.ui?.visibility, ['app']);
  assert.deepEqual(openTool?._meta?.['openai/ui']?.entrypoints, [{ type: 'thread' }]);
  assert.deepEqual(requestTool?._meta?.ui?.visibility, ['app']);
}

async function verifyAppResource(client) {
  const uri = 'ui://luming-studio-ii/app';
  const iconSrc =
    'data:image/png;base64,' +
    (await readFile(join(pluginRoot, 'assets', 'icon64.png'))).toString('base64');
  assert.equal(client.getServerVersion()?.icons?.[0]?.src, iconSrc);
  const resources = await client.listResources();
  const resource = resources.resources.find((candidate) => candidate.uri === uri);
  assert.equal(resource?.icons?.[0]?.src, iconSrc);
  const app = (await client.readResource({ uri })).contents[0];
  assert.equal(app?.mimeType, 'text/html;profile=mcp-app');
  assert.match(app?.text ?? '', /<script/);
  assert.ok(app?.text?.includes(iconSrc));
  assert.deepEqual(app?._meta?.ui?.csp?.connectDomains, []);
  assert.equal(app?._meta?.['openai/ui']?.preferredDisplayMode, 'fullscreen');
}

async function openWorkbench(client) {
  await verifyAppTools(client);
  await verifyAppResource(client);
  const open = await client.callTool({ name: 'studio_open', arguments: {} });
  const { id } = decodeFrame(open, 'session');
  assert.deepEqual(Object.keys(open._meta.session).sort(), ['expiresAtMillis', 'id']);
  assert.equal(open.structuredContent.data.boardId, undefined);

  return id;
}

function createAppRpc(client, sessionId) {
  const { create, fromBinary, toBinary } = requireServer('@bufbuild/protobuf');

  return async (service, method, input, current = sessionId) => {
    const body = Buffer.from(toBinary(method.input, create(method.input, input))).toString(
      'base64',
    );
    const result = await client.callTool({
      name: 'studio_app_request',
      arguments: {
        version: 1,
        action: 'request',
        sessionId: current,
        service: service.typeName,
        method: method.name,
        body,
      },
    });
    const privateResponse = decodeFrame(result, 'response');
    assert.equal(privateResponse.status, 200);
    assert.equal(privateResponse.contentType, 'application/protobuf');

    return fromBinary(method.output, Buffer.from(privateResponse.body, 'base64'));
  };
}

async function verifyBoardRoundtrip(client, sessionId, rpc) {
  const { create, toBinary } = requireServer('@bufbuild/protobuf');
  const { BoardCatalogService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/catalog/service',
  );
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const { receipt } = await rpc(BoardCatalogService, BoardCatalogService.method.createBoard, {
    commandId: 'packaged-mcp-create',
    title: 'MCP runtime smoke',
  });
  assert.equal(receipt?.outcome.case, 'created');
  const { boardId, entryVersion } = receipt.outcome.value;
  const { scene } = await rpc(WhiteboardService, WhiteboardService.method.getBoardScene, {
    boardId,
  });
  assert.equal(scene?.title, 'MCP runtime smoke');
  assert.equal(scene?.access?.canEdit, true);

  const scopedOpen = await client.callTool({ name: 'studio_open', arguments: { boardId } });
  const { id: scopedSessionId } = decodeFrame(scopedOpen, 'session');
  const scopedScene = await rpc(
    WhiteboardService,
    WhiteboardService.method.getBoardScene,
    { boardId },
    scopedSessionId,
  );
  assert.equal(scopedScene.scene?.boardId, boardId);
  const wrongBoard = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'request',
      sessionId: scopedSessionId,
      service: WhiteboardService.typeName,
      method: WhiteboardService.method.getBoardScene.name,
      body: Buffer.from(
        toBinary(
          WhiteboardService.method.getBoardScene.input,
          create(WhiteboardService.method.getBoardScene.input, { boardId: 'different-board' }),
        ),
      ).toString('base64'),
    },
  });
  assert.equal(wrongBoard.structuredContent.error.code, 'INVALID_ARGUMENT');
  await client.callTool({
    name: 'studio_app_request',
    arguments: { version: 1, action: 'close', sessionId: scopedSessionId },
  });

  const found = await client.callTool({ name: 'artifact_list', arguments: { query: 'runtime' } });
  const { artifacts } = found.structuredContent.data;
  assert.deepEqual(
    artifacts.map(({ updatedAt, ...board }) => board),
    [
      {
        id: boardId,
        title: 'MCP runtime smoke',
        type: 'whiteboard',
        pinned: false,
        canManage: true,
        entryVersion: entryVersion.toString(),
        revision: scene.boardRevision.toString(),
      },
    ],
  );
  assert.ok(Number.isFinite(Date.parse(artifacts[0].updatedAt)));

  const rejected = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'request',
      sessionId,
      service: 'https://example.invalid',
      method: 'ListBoards',
    },
  });
  assert.equal(rejected.isError, true);
  assert.equal(rejected.structuredContent.error.code, 'INVALID_ARGUMENT');
  assert.equal(rejected._meta, undefined);

  return boardId;
}

async function verifyFolderRoundtrip(client, rpc, boardId) {
  const { BoardCatalogService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/catalog/service',
  );
  const { createFolder, moveBoardToFolder } = BoardCatalogService.method;
  const projectId = 'c1c2f3900cb44a7bb7c273ed95e7c460';
  const designId = 'bef8f66cb6b9426c8de419695b3f45fe';
  await rpc(BoardCatalogService, createFolder, { folderId: projectId, name: '项目' });
  await rpc(BoardCatalogService, createFolder, {
    folderId: designId,
    parentFolderId: projectId,
    name: '设计',
  });
  await rpc(BoardCatalogService, moveBoardToFolder, { boardId, folderId: designId });
  const result = await client.callTool({ name: 'folder_list', arguments: { folderId: designId } });
  assert.equal(result.structuredContent?.ok, true);
  assert.deepEqual(result.structuredContent.data.path, [
    { type: 'folder', id: projectId, name: '项目' },
    { type: 'folder', id: designId, name: '设计' },
  ]);
  assert.deepEqual(result.structuredContent.data.items, [
    { type: 'whiteboard', id: boardId, name: 'MCP runtime smoke' },
  ]);
  const read = await client.callTool({
    name: 'artifact_read',
    arguments: { boardId, mode: 'summary' },
  });
  assert.equal(read.structuredContent?.ok, true);
}

async function verifyFolderPurge(client, rpc, folderId) {
  const { BoardCatalogService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/catalog/service',
  );
  const { previewFolderDelete, deleteFolder, previewFolderPurge, listDeletedFolders } =
    BoardCatalogService.method;
  const removal = await rpc(BoardCatalogService, previewFolderDelete, { folderId });
  const trashCommand = {
    folderId,
    recursive: true,
    expectedVersion: removal.preview.version,
    commandId: 'packaged-folder-trash',
  };
  const { batch } = await rpc(BoardCatalogService, deleteFolder, trashCommand);
  const { preview } = await rpc(BoardCatalogService, previewFolderPurge, {
    batchId: batch.batchId,
  });
  assert.equal(preview.counts.boards, 2);
  assert.equal(preview.counts.htmlPages, 1);
  const purge = await client.callTool({
    name: 'folder_manage',
    arguments: {
      action: 'purge',
      batchId: batch.batchId,
      expectedVersion: preview.version,
      commandId: 'packaged-folder-purge',
    },
  });
  assert.equal(purge.structuredContent?.data?.receipt?.batchId, batch.batchId);
  const replay = await client.callTool({
    name: 'folder_manage',
    arguments: { action: 'delete', ...trashCommand },
  });
  assert.deepEqual(replay.structuredContent, { ok: true, data: { purgedBatchId: batch.batchId } });
  const remaining = await rpc(BoardCatalogService, listDeletedFolders, { pageSize: 10 });
  assert.ok(!remaining.batches.some((entry) => entry.batchId === batch.batchId));
}

async function verifyArchiveRoundtrip(client, sessionId) {
  const { fromBinary } = requireServer('@bufbuild/protobuf');
  const { ImportBoardArchiveResponseSchema } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/archives/service',
  );
  const archive = await readFile(
    join(serverRoot, 'tests', 'fixtures', 'archives', 'legacy-v4.studio.zip'),
  );
  const middle = Math.floor(archive.byteLength / 2);
  const first = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'upload',
      sessionId,
      size: archive.byteLength,
      offset: 0,
      data: archive.subarray(0, middle).toString('base64'),
    },
  });
  const { transferId, nextOffset } = decodeFrame(first, 'transfer');
  assert.equal(nextOffset, middle);
  const second = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'upload',
      sessionId,
      transferId,
      size: archive.byteLength,
      offset: middle,
      data: archive.subarray(middle).toString('base64'),
    },
  });
  assert.equal(decodeFrame(second, 'transfer').nextOffset, archive.byteLength);

  const imported = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'request',
      sessionId,
      service: 'luming.studio.v1.BoardArchiveService',
      method: 'ImportBoardArchive',
      commandId: 'packaged-mcp-archive',
      uploadId: transferId,
    },
  });
  const importedResponse = decodeFrame(imported, 'response');
  assert.equal(importedResponse.status, 200);
  const { receipt: archiveReceipt } = fromBinary(
    ImportBoardArchiveResponseSchema,
    Buffer.from(importedResponse.body, 'base64'),
  );
  assert.equal(archiveReceipt?.outcome.case, 'imported');

  return archiveReceipt.outcome.value.boardId;
}

async function verifySuggestionRoundtrip(client, sessionId, rpc, reviewBoard, dataRoot) {
  const { create, fromJson, toBinary } = requireServer('@bufbuild/protobuf');
  const { BoardSuggestionService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/suggestions/service',
  );
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const reviewedObject = 'release-scope';
  const review = await rpc(
    BoardSuggestionService,
    BoardSuggestionService.method.createBoardReviewSource,
    {
      boardId: reviewBoard,
      commandId: 'packaged-mcp-freeze',
      expectedBoardRevision: 0n,
      origin: { case: 'selection', value: { objectIds: [reviewedObject] } },
    },
  );
  assert.ok(review.source?.sourceId);
  assert.deepEqual(review.source.objectIds, [reviewedObject]);
  assert.equal(review.source.targetsBoardRevision, 0n);
  const [capturedObject] = review.source.targets;
  assert.equal(capturedObject?.objectId, reviewedObject);
  assert.equal(capturedObject?.geometryVersion, 0n);
  assert.ok(capturedObject.geometry);
  const { x, y, width, height, rotation } = capturedObject.geometry;
  const resizedWidth = width + 40;
  const expectedGeometryVersion = String(capturedObject.geometryVersion);
  const proposal = {
    boardId: reviewBoard,
    sourceId: review.source.sourceId,
    commandId: 'packaged-mcp-suggest',
    observation: '冻结范围需要人工确认。',
    options: [
      {
        optionId: 'lock-shape',
        label: '扩大并锁定该对象',
        operations: [
          {
            geometry: {
              transform: {
                kind: 'BOARD_TRANSFORM_KIND_RESIZE',
                objects: [
                  {
                    target: { objectId: reviewedObject, expectedGeometryVersion },
                    geometry: { x, y, width: resizedWidth, height, rotation },
                  },
                ],
              },
            },
          },
          {
            geometry: {
              changeLock: {
                locked: true,
                targets: [{ objectId: reviewedObject, expectedGeometryVersion }],
              },
            },
          },
        ],
      },
      {
        optionId: 'remove-shape',
        label: '移除该对象',
        edit: {
          geometry: {
            delete: { targets: [{ objectId: reviewedObject, expectedGeometryVersion }] },
          },
        },
      },
    ],
  };
  const backend = JSON.parse(await readFile(join(dataRoot, 'service.json'), 'utf8'));
  assert.ok(backend.token !== backend.agentToken, 'Owner and Agent credentials are distinct.');
  const submit = BoardSuggestionService.method.submitBoardSuggestion;
  const submitBody = toBinary(
    submit.input,
    fromJson(submit.input, {
      ...proposal,
      options: proposal.options.map(({ edit, ...option }) => ({ ...option, ...edit })),
    }),
  );
  assert.equal(await privateHttpStatus(backend, backend.token, submit, submitBody), 403);
  const appSubmit = await client.callTool({
    name: 'studio_app_request',
    arguments: {
      version: 1,
      action: 'request',
      sessionId,
      service: BoardSuggestionService.typeName,
      method: submit.name,
      body: Buffer.from(submitBody).toString('base64'),
    },
  });
  assert.equal(appSubmit.structuredContent.error.code, 'INVALID_ARGUMENT');

  const { tools } = await client.listTools();
  const modelTool = tools.find(({ name }) => name === 'artifact_suggest');
  const choices = modelTool?.inputSchema.properties?.options?.items?.anyOf;
  assert.ok(choices?.some(({ required }) => required.includes('edit')));
  assert.ok(choices.some(({ properties }) => properties.operations?.maxItems === 60));
  assert.equal(
    tools.some(({ name }) => /^(?:artifact_accept|artifact_withdraw)$/u.test(name)),
    false,
  );

  const invalid = await client.callTool({
    name: 'artifact_suggest',
    arguments: {
      ...proposal,
      commandId: 'invalid-both-review-formats',
      options: [
        { ...proposal.options[0], edit: proposal.options[0].operations[0] },
        proposal.options[1],
      ],
    },
  });
  assert.equal(invalid.isError, true);

  const submitted = await client.callTool({
    name: 'artifact_suggest',
    arguments: proposal,
  });
  assert.notEqual(submitted.isError, true);
  const { proposalId, proposalVersion } = submitted.structuredContent.data.suggestion;
  const selection = {
    boardId: reviewBoard,
    proposalId,
    optionId: 'lock-shape',
    expectedProposalVersion: BigInt(proposalVersion),
  };
  const preview = await rpc(
    BoardSuggestionService,
    BoardSuggestionService.method.previewBoardSuggestion,
    selection,
  );
  assert.equal(preview.result.case, 'preview');
  const staged = preview.result.value.changedObjects.find(
    ({ objectId }) => objectId === reviewedObject,
  );
  assert.equal(staged?.geometry?.width, resizedWidth);
  assert.equal(staged?.locked, true);
  const beforeAccept = await rpc(WhiteboardService, WhiteboardService.method.getBoardScene, {
    boardId: reviewBoard,
  });
  assert.equal(beforeAccept.scene.boardRevision, 0n);
  assert.equal(
    beforeAccept.scene.objects.find(({ objectId }) => objectId === reviewedObject)?.locked,
    false,
  );
  const accept = BoardSuggestionService.method.acceptBoardSuggestion;
  const acceptance = {
    ...selection,
    commandId: 'packaged-mcp-accept',
  };
  assert.equal(
    await privateHttpStatus(
      backend,
      backend.agentToken,
      accept,
      toBinary(accept.input, create(accept.input, acceptance)),
    ),
    403,
  );
  const accepted = await rpc(BoardSuggestionService, accept, acceptance);
  assert.equal(accepted.receipt?.outcome.case, 'applied');
  const confirmed = await rpc(WhiteboardService, WhiteboardService.method.getBoardScene, {
    boardId: reviewBoard,
  });
  assert.equal(confirmed.scene.boardRevision, 1n);
  assert.equal(
    confirmed.scene.objects.find(({ objectId }) => objectId === reviewedObject)?.geometry?.width,
    resizedWidth,
  );
  assert.equal(
    confirmed.scene.objects.find(({ objectId }) => objectId === reviewedObject)?.locked,
    true,
  );
}

async function verifyManagedGuestAssetSnapshot(rpc, boardId, install) {
  const { create, fromBinary, toBinary } = requireServer('@bufbuild/protobuf');
  const { BoardSharingService, SharingScope } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/sharing/service',
  );
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const { getBoardSharing, updateBoardSharing, inspectBoardInvitation, joinBoardInvitation } =
    BoardSharingService.method;
  const current = await rpc(BoardSharingService, getBoardSharing, { boardId });
  await rpc(BoardSharingService, updateBoardSharing, {
    boardId,
    commandId: 'runtime-refresh-probe',
    expectedVersion: current.sharing.version,
    operation: { case: 'setScope', value: { scope: SharingScope.LOCAL } },
  });
  const next = await rpc(BoardSharingService, getBoardSharing, { boardId });
  const invite = new URL(next.sharing.links.find(({ enabled, url }) => enabled && url)?.url);
  assert.equal(invite.protocol, 'http:');
  assert.equal(invite.hostname, '127.0.0.1');
  const invitationToken = new URLSearchParams(invite.hash.slice(1)).get('invite');
  assert.ok(invitationToken);

  function guestRpc(method, input, cookie) {
    const headers = new Headers({ 'content-type': 'application/protobuf' });
    if (cookie) {
      headers.set('cookie', cookie);
    }
    return fetch(new URL('/' + method.parent.typeName + '/' + method.name, invite), {
      method: 'POST',
      headers,
      body: Buffer.from(toBinary(method.input, create(method.input, input))),
      signal: AbortSignal.timeout(5000),
    });
  }

  const staged = await guestRpc(inspectBoardInvitation, { boardId, invitationToken });
  assert.equal(staged.status, 200);
  const cookie = staged.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  await staged.body?.cancel();
  const joined = await guestRpc(
    joinBoardInvitation,
    { boardId, invitationToken, name: 'Managed Web bundle guest' },
    cookie,
  );
  assert.equal(joined.status, 200);
  const member = fromBinary(joinBoardInvitation.output, new Uint8Array(await joined.arrayBuffer()));
  assert.equal(member.session?.boardId, boardId);

  const entry = new URL('/', invite);
  const filename = 'runtime-refresh-probe.js';
  const asset = new URL('/assets/' + filename, invite);
  const load = (url) => fetch(url, { signal: AbortSignal.timeout(5000) });
  const initial = await load(entry);
  assert.equal(initial.status, 200);
  const originalHtml = await initial.text();
  assert.match(originalHtml, /data-studio-guest-entry="true"/u);
  assert.equal((await load(asset)).status, 404);

  const web = join(install, 'runtime', 'web');
  const indexPath = join(web, 'index.html');
  const assetPath = join(web, 'assets', filename);
  const originalIndex = await readFile(indexPath);
  const javascript = 'export const refreshed = true;\n';
  try {
    await writeFile(assetPath, javascript);
    await writeFile(indexPath, `<html><script src="/assets/${filename}"></script></html>`);
    const stillServing = await load(entry);
    assert.equal(stillServing.status, 200);
    assert.equal(await stillServing.text(), originalHtml);
    assert.equal((await load(asset)).status, 404);
    const stillAuthorized = await guestRpc(
      WhiteboardService.method.getBoardScene,
      { boardId },
      cookie,
    );
    assert.equal(stillAuthorized.status, 200);
    await stillAuthorized.body?.cancel();
  } finally {
    await writeFile(indexPath, originalIndex);
    await rm(assetPath, { force: true });
  }
}

async function verifyLivePanelReading(invoke, boardId, objectId) {
  const panel = await invoke('studio_app_request', { version: 1, action: 'connect', boardId });
  const panelSession = panel._meta?.session?.id;
  assert.ok(panelSession);
  const view = { boardId, viewId: 'packaged-mcp-view', mode: 'context' };
  const camera = { x: 80, y: -35, zoom: 0.75 };
  const synced = await invoke('studio_app_request', {
    version: 1,
    action: 'view',
    sessionId: panelSession,
    viewId: view.viewId,
    sequence: 1,
    state: {
      boardId,
      selectedIds: [objectId],
      selectedCount: 1,
      viewport: camera,
      focusedObjectId: objectId,
    },
  });
  assert.equal(synced.structuredContent?.ok, true);
  const focused = await invoke('artifact_read', view);
  assert.equal(focused.structuredContent?.data?.source, 'live-panel');
  assert.deepEqual(focused.structuredContent.data.contexts[0].selectedIds, [objectId]);
  assert.deepEqual(focused.structuredContent.data.contexts[0].viewport, camera);
  await invoke('studio_app_request', { version: 1, action: 'close', sessionId: panelSession });
  const closed = await invoke('artifact_read', view);
  assert.equal(closed.structuredContent?.error?.code, 'LIVE_CONTEXT_REQUIRED');
}

async function verifyModelReadingAndWriting(client, rpc, boardId) {
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const objectId = 'release-scope';
  const invoke = async (name, args) => client.callTool({ name, arguments: args });
  const overview = await invoke('artifact_context', {
    boardId,
    scope: { kind: 'objects', objectIds: [objectId] },
    include: ['overview', 'text'],
  });
  assert.equal(overview.structuredContent?.ok, true);
  assert.deepEqual(
    overview.structuredContent.data.objects.map(({ id }) => id),
    [objectId],
  );
  assert.ok(overview.content.every(({ type }) => type !== 'image'));

  const read = await invoke('artifact_read', { boardId, mode: 'objects', ids: [objectId] });
  assert.equal(read.structuredContent?.ok, true);
  const [target] = read.structuredContent.data.items;
  assert.equal(target.id, objectId);
  const expectedGeometryVersion = target.object.geometryVersion;
  assert.match(expectedGeometryVersion, /^\d+$/u);
  await verifyLivePanelReading(invoke, boardId, objectId);
  const taskId = 'packaged-mcp-scoped-agent';
  const activity = await invoke('artifact_activity', {
    action: 'begin',
    boardId,
    taskId,
    label: '检查已授权对象',
    scope: { objectIds: [objectId] },
  });
  assert.equal(activity.structuredContent?.ok, true);
  const { generation } = activity.structuredContent.data;
  assert.ok(generation);
  const command = {
    boardId,
    taskId,
    generation,
    commandId: 'packaged-mcp-agent-unlock',
    operations: [
      {
        geometry: {
          changeLock: { locked: false, targets: [{ objectId, expectedGeometryVersion }] },
        },
      },
    ],
  };
  const lookup = { ...command, mode: 'operation-receipt' };
  const missing = await invoke('artifact_read', lookup);
  assert.equal(missing.structuredContent?.error?.code, 'COMMIT_RESULT_UNKNOWN');
  const before = await rpc(WhiteboardService, WhiteboardService.method.getBoardScene, {
    boardId,
  });
  assert.equal(
    before.scene?.objects.find((candidate) => candidate.objectId === objectId)?.locked,
    true,
  );
  const applied = await invoke('artifact_apply', command);
  assert.equal(applied.structuredContent?.ok, true);
  assert.ok(applied.structuredContent.data.receipt.applied);
  const { scene } = await rpc(WhiteboardService, WhiteboardService.method.getBoardScene, {
    boardId,
  });
  assert.equal(scene.objects.find((candidate) => candidate.objectId === objectId)?.locked, false);

  const ended = await invoke('artifact_activity', { action: 'end', boardId, taskId, generation });
  assert.equal(ended.structuredContent?.ok, true);
  const committed = await invoke('artifact_read', lookup);
  assert.equal(committed.structuredContent?.ok, true);
  assert.deepEqual(
    committed.structuredContent.data.receipt,
    applied.structuredContent.data.receipt,
  );
  const replay = await invoke('artifact_apply', command);
  assert.deepEqual(replay.structuredContent?.data?.receipt, applied.structuredContent.data.receipt);
  const stale = await invoke('artifact_apply', {
    ...command,
    commandId: 'packaged-mcp-agent-ended',
  });
  assert.equal(stale.isError, true);
  assert.equal(stale.structuredContent?.ok, false);
}

async function verifyClosedWorkbenchFolderTools(client) {
  const invoke = async (name, args) => client.callTool({ name, arguments: args });
  const project = 'packaged-agent-project';
  const archive = 'packaged-agent-archive';
  const root = await invoke('folder_manage', { action: 'create', folderId: project, name: '项目' });
  assert.equal(root.structuredContent?.ok, true);
  const child = await invoke('folder_manage', {
    action: 'create',
    folderId: archive,
    parentFolderId: project,
    name: '归档',
  });
  assert.equal(child.structuredContent?.ok, true);
  const renamed = await invoke('folder_manage', {
    action: 'rename',
    folderId: archive,
    name: '验收',
  });
  assert.equal(renamed.structuredContent?.data?.folder?.name, '验收');
  const created = await invoke('artifact_manage', {
    action: 'create',
    commandId: 'packaged-agent-new-folder-board',
    title: '验收清单',
    folderId: archive,
  });
  assert.equal(created.structuredContent?.data?.folderId, archive);
  const original = await invoke('artifact_manage', {
    action: 'create',
    commandId: 'packaged-agent-original-board',
    title: '已有白板',
  });
  assert.equal(original.structuredContent?.ok, true);
  const boardId = original.structuredContent.data.artifact.id;
  const moved = await invoke('artifact_manage', { action: 'move', boardId, folderId: archive });
  assert.deepEqual(moved.structuredContent, { ok: true, data: { boardId, folderId: archive } });
  const result = await invoke('folder_list', { folderId: archive });
  assert.equal(result.structuredContent?.ok, true);
  assert.deepEqual(
    result.structuredContent.data.path.map(({ name }) => name),
    ['项目', '验收'],
  );
  const boardIds = result.structuredContent.data.items.map(({ id }) => id).sort();
  assert.deepEqual(boardIds, [boardId, created.structuredContent.data.artifact.id].sort());

  return { folderId: archive, boardIds };
}

async function verifyNativeSvgSource(client, rpc, boardId) {
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const { getBoardScene, getSvgPreviews } = WhiteboardService.method;
  const invoke = (name, args) => client.callTool({ name, arguments: args });
  const taskId = 'packaged-native-svg';
  const objectId = 'packaged-svg-code';
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#f5f5f5"/></svg>';
  const started = await invoke('artifact_activity', {
    action: 'begin',
    boardId,
    taskId,
    label: 'SVG 源码验收',
    scope: { bounds: { x: 40, y: 40, width: 500, height: 300 } },
  });
  assert.equal(started.structuredContent?.ok, true);
  const { generation } = started.structuredContent.data;
  const create = await invoke('artifact_apply', {
    boardId,
    taskId,
    generation,
    commandId: 'packaged-svg-create',
    operations: [
      {
        geometry: {
          create: {
            object: {
              objectId,
              kind: 'svg',
              label: '源码图解',
              geometry: { x: 80, y: 80, width: 160, height: 90 },
            },
            initialPayload: { svg: { source } },
          },
        },
      },
    ],
  });
  assert.ok(create.structuredContent?.data?.receipt?.applied);
  const read = { boardId, elementId: objectId, mode: 'source' };
  const original = await invoke('artifact_read', read);
  assert.equal(original.structuredContent?.data?.svg, source);
  const { svgPreviews } = await rpc(WhiteboardService, getBoardScene, { boardId });
  assert.equal(svgPreviews, true);
  async function readPreview(payloadVersion) {
    const target = { objectId, payloadVersion: BigInt(payloadVersion), edge: 256 };
    const deadline = performance.now() + 5000;
    do {
      const response = await rpc(WhiteboardService, getSvgPreviews, {
        boardId,
        targets: [target],
      });
      assert.equal(response.boardId, boardId);
      assert.equal(response.processedCount, 1);
      const [preview] = response.previews;
      if (preview) {
        assert.deepEqual(
          {
            objectId: preview.objectId,
            payloadVersion: preview.payloadVersion,
            edge: preview.edge,
          },
          target,
        );
        const png = Buffer.from(preview.png);
        assert.equal(png.readUInt32BE(0), 0x89504e47);
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [256, 144]);

        return png;
      }

      await delay(50);
    } while (performance.now() < deadline);

    throw new Error('The packaged SVG worker did not prepare a preview.');
  }
  const originalVersion = original.structuredContent.data.sourceRevision;
  const originalPreview = await readPreview(originalVersion);
  const nextSource = source.replace('#f5f5f5', '#2d3142');
  const save = await invoke('artifact_apply', {
    boardId,
    taskId,
    generation,
    commandId: 'packaged-svg-update',
    operations: [
      {
        content: {
          objectId,
          expectedPayloadVersion: originalVersion,
          svgSource: { source: nextSource },
        },
      },
    ],
  });
  assert.ok(save.structuredContent?.data?.receipt?.applied);
  const saved = await invoke('artifact_read', read);
  assert.equal(saved.structuredContent?.data?.svg, nextSource);
  const stale = await rpc(WhiteboardService, getSvgPreviews, {
    boardId,
    targets: [{ objectId, payloadVersion: BigInt(originalVersion), edge: 256 }],
  });
  assert.deepEqual(stale.previews, []);
  const savedPreview = await readPreview(saved.structuredContent.data.sourceRevision);
  assert.notDeepEqual(savedPreview, originalPreview);
  await invoke('artifact_activity', { action: 'end', boardId, taskId, generation });
}

async function protocolSmoke(client, dataRoot, install) {
  const closed = await verifyClosedWorkbenchFolderTools(client);
  const { pageId, pageSource } = await verifyClosedWorkbenchHtmlPage(client, closed.folderId);
  const sessionId = await openWorkbench(client);
  const rpc = createAppRpc(client, sessionId);
  await verifyWorkbenchWorks(rpc, closed, pageId, pageSource);
  await verifyFolderPurge(client, rpc, closed.folderId);
  const document = await verifyDocumentModelTools(client);
  const workbook = await verifyWorkbookModelTools(client);
  await verifyComposerMentions(client, document, workbook);
  await verifyWorkbookPanel(rpc, workbook);
  await verifyConcurrentWorkbookExports(rpc);
  const boardId = await verifyBoardRoundtrip(client, sessionId, rpc);
  await verifyFolderRoundtrip(client, rpc, boardId);
  const reviewBoard = await verifyArchiveRoundtrip(client, sessionId);
  await verifySuggestionRoundtrip(client, sessionId, rpc, reviewBoard, dataRoot);
  await verifyModelReadingAndWriting(client, rpc, reviewBoard);
  await verifyNativeSvgSource(client, rpc, reviewBoard);
  await verifyManagedGuestAssetSnapshot(rpc, boardId, install);
  await client.callTool({
    name: 'studio_app_request',
    arguments: { version: 1, action: 'close', sessionId },
  });

  return boardId;
}

async function verifyDocumentModelTools(client) {
  const created = await client.callTool({
    name: 'document_write',
    arguments: {
      action: 'create',
      title: '通讯协议手册（打包验证）',
      commandId: 'packaged-document-create',
      blocks: [
        { kind: 'heading', id: 'retry', level: 1, text: '重试' },
        { kind: 'text', id: 'retain-input', markdown: '失败后保留输入。' },
        { kind: 'heading', id: 'reset', level: 1, text: '重置' },
      ],
    },
  });
  assert.equal(created.structuredContent?.ok, true);
  const { documentId, revision } = created.structuredContent.data;
  assert.ok(documentId);
  const read = await client.callTool({
    name: 'artifact_context',
    arguments: { documentId, revision, sectionId: 'retry' },
  });
  assert.equal(read.isError, undefined);
  assert.equal(read.content[0]?.type, 'text');
  assert.match(read.content[0].text, /失败后保留输入/u);
  assert.doesNotMatch(read.content[0].text, /重置/u);
  return { documentId, revision };
}

async function verifyComposerMentions(client, document, workbook) {
  assert.equal(
    client.getServerCapabilities()?.extensions?.['openai/mentions']?.searchTool,
    'studio_mentions',
  );
  const result = await client.callTool({
    name: 'studio_mentions',
    arguments: { query: '通讯协议' },
  });
  const documentUri = `studio://works/document/${document.documentId}/${document.revision}`;
  const workbookUri = `studio://works/workbook/${workbook.workbookId}/${workbook.revision}`;
  assert.deepEqual(result.content, []);
  assert.deepEqual(
    result.structuredContent?.items.map(({ uri }) => uri).sort(),
    [documentUri, workbookUri].sort(),
  );
  assert.doesNotMatch(JSON.stringify(result.structuredContent), /失败后保留输入|新说明/u);
  const [documentReference, workbookReference] = await Promise.all([
    client.readResource({ uri: documentUri }),
    client.readResource({ uri: workbookUri }),
  ]);
  assert.deepEqual(
    documentReference.contents.map(({ uri }) => uri),
    [documentUri],
  );
  assert.deepEqual(
    workbookReference.contents.map(({ uri }) => uri),
    [workbookUri],
  );
  assert.ok(documentReference.contents[0]?.text.includes(JSON.stringify(document)));
  assert.ok(workbookReference.contents[0]?.text.includes(JSON.stringify(workbook.workbookId)));
}

async function verifyWorkbookModelTools(client) {
  async function call(name, arguments_) {
    const reply = await client.callTool({ name, arguments: arguments_ });
    assert.equal(reply.structuredContent?.ok, true);
    return reply.structuredContent.data;
  }

  const { workbook } = await call('workbook_manage', {
    action: 'create',
    commandId: 'packaged-workbook-create',
    title: '通讯协议验收',
    sheets: [
      {
        name: '用例字段',
        columnNames: ['字段号', '说明'],
        rows: [{ values: ['07', '旧说明'] }, { values: ['12', '保留说明'] }],
      },
      { name: '指令字段', columnNames: ['编号'] },
    ],
  });
  const { workbookId, revision, sheets } = workbook;
  assert.deepEqual(
    sheets.map(({ name }) => name),
    ['用例字段', '指令字段'],
  );
  const [{ sheetId, columns }] = sheets;
  const range = { action: 'range', workbookId, sheetId, rowLimit: 2, columnLimit: 2 };
  const before = await call('workbook_read', { ...range, revision });
  const updated = await call('workbook_manage', {
    action: 'set_cells',
    commandId: 'packaged-workbook-edit',
    workbookId,
    sheetId,
    expectedRevision: revision,
    cells: [{ rowId: before.rows[0].rowId, columnId: columns[1].columnId, value: '新说明' }],
  });
  assert.notEqual(updated.workbook.revision, revision);
  const after = await call('workbook_read', { ...range, revision: updated.workbook.revision });
  assert.deepEqual(
    after.rows.map(({ values }) => values),
    [
      ['07', '新说明'],
      ['12', '保留说明'],
    ],
  );
  const { artifacts } = await call('artifact_list', { kinds: ['workbook'], query: workbook.title });
  assert.equal(artifacts[0]?.id, workbookId);
  const context = await call('artifact_context', {
    workbookId,
    sheetId,
    address: 'A1:B3',
    revision: updated.workbook.revision,
  });
  assert.equal(context.revision, updated.workbook.revision);
  assert.equal(context.sheets[0]?.csv, '字段号,说明\r\n07,新说明\r\n12,保留说明');
  const receipt = await call('workbook_export', {
    workbookId,
    revision: updated.workbook.revision,
  });
  assert.equal(receipt.revision, updated.workbook.revision);
  assert.equal(receipt.workbookId, workbookId);
  const downloaded = await readFile(receipt.downloadPath);
  assert.equal(downloaded.length, receipt.size);
  assert.equal(downloaded.subarray(0, 2).toString(), 'PK');
  const html = await call('workbook_export', {
    workbookId,
    revision: updated.workbook.revision,
    format: 'html',
  });
  assert.equal(html.mimeType, 'text/html');
  assert.match(await readFile(html.downloadPath, 'utf8'), /新说明/);
  return updated.workbook;
}

async function verifyWorkbookPanel(rpc, { workbookId, revision, sheets }) {
  const { WorkbookService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/workbooks/service',
  );
  const saved = { workbookId, revision: BigInt(revision) };
  const { getWorkbook, readWorkbookRange, exportWorkbook } = WorkbookService.method;
  const { workbook } = await rpc(WorkbookService, getWorkbook, saved);
  assert.equal(workbook.workbookId, workbookId);
  const { rows } = await rpc(WorkbookService, readWorkbookRange, {
    ...saved,
    sheetId: sheets[0].sheetId,
    rowLimit: 1,
    columnLimit: 2,
  });
  assert.deepEqual(
    rows[0].values.map((cell) => cell.value.value),
    ['07', '新说明'],
  );
  const file = await rpc(WorkbookService, exportWorkbook, saved);
  assert.match(file.fileName, /\.xlsx$/u);
  assert.equal(Buffer.from(file.content.subarray(0, 2)).toString(), 'PK');
  const history = await rpc(WorkbookService, WorkbookService.method.listWorkbookRevisions, {
    workbookId,
    pageSize: 2,
  });
  assert.deepEqual(
    history.revisions.map((entry) => entry.revision),
    [saved.revision, 0n],
  );
}

async function verifyConcurrentWorkbookExports(rpc) {
  const { WorkbookService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/workbooks/service',
  );
  const { unzipSync, strFromU8 } = requireServer('fflate');
  const { createWorkbook, exportWorkbook } = WorkbookService.method;
  const books = [];
  for (const offset of [10000, 20000]) {
    const rows = Array.from({ length: 1024 }, (_, row) => ({
      values: Array.from({ length: 8 }, (_, column) => ({
        value: { case: 'number', value: offset + row * 8 + column },
      })),
    }));
    const { workbook } = await rpc(WorkbookService, createWorkbook, {
      commandId: 'export-' + offset,
      title: '导出核对 ' + offset,
      sheets: [{ name: '流水', columnNames: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], rows }],
    });
    books.push({ offset, workbook });
  }

  await Promise.all(
    books.map(async ({ offset, workbook }) => {
      const { content } = await rpc(WorkbookService, exportWorkbook, {
        workbookId: workbook.workbookId,
        revision: workbook.revision,
      });
      const sheet = strFromU8(unzipSync(content)['xl/worksheets/sheet1.xml']);
      assert.ok(sheet.includes('<v>' + offset + '</v>'));
      assert.ok(sheet.includes('<v>' + (offset + 8191) + '</v>'));
    }),
  );
}

async function verifyClosedWorkbenchHtmlPage(client, folderId) {
  const pageTitle = '后台创建的交互页面';
  const pageSource = '<!doctype html><title>计数</title><button>加一</button>';
  const createdPage = await client.callTool({
    name: 'html_page_manage',
    arguments: {
      action: 'create',
      commandId: 'packaged-html-page-create',
      title: pageTitle,
      source: pageSource,
      folderId,
    },
  });
  assert.equal(createdPage.structuredContent?.ok, true);
  const { id: pageId } = createdPage.structuredContent.data.page;
  const readPage = await client.callTool({
    name: 'html_page_read',
    arguments: { action: 'source', pageId },
  });
  assert.equal(readPage.structuredContent?.data?.html, pageSource);

  return { pageId, pageSource };
}

async function verifyWorkbenchWorks(rpc, closed, pageId, pageSource) {
  const { BoardCatalogService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/catalog/service',
  );
  const panelFolder = await rpc(BoardCatalogService, BoardCatalogService.method.listFolder, {
    folderId: closed.folderId,
    pageSize: 10,
  });
  assert.deepEqual(
    panelFolder.items.map(({ item }) => item.case === 'board' && item.value.boardId).sort(),
    closed.boardIds,
  );
  const works = await rpc(BoardCatalogService, BoardCatalogService.method.listFolder, {
    folderId: closed.folderId,
    pageSize: 10,
    includeHtmlPages: true,
  });
  const pageEntry = works.items.find(({ item }) => item.case === 'htmlPage');
  assert.equal(pageEntry?.item.value.pageId, pageId);
  const { HtmlPageService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/html-pages/service',
  );
  const { page } = await rpc(HtmlPageService, HtmlPageService.method.getHtmlPage, { pageId });
  assert.equal(page?.source, pageSource);
}

async function closeProbeBackend(dataRoot) {
  let record;
  try {
    record = JSON.parse(await readFile(join(dataRoot, 'service.json'), 'utf8'));
  } catch (error) {
    if (error instanceof Error && error.code === 'ENOENT') {
      return;
    }

    throw error;
  }

  const origin = new URL(record.origin);
  assert.equal(origin.protocol, 'http:');
  assert.equal(origin.hostname, '127.0.0.1');
  assert.ok(Number.isInteger(record.pid) && record.pid > 0);

  try {
    process.kill(record.pid, 0);
    const endpoint = new URL('/studio-private/runtime', origin);
    const response = await fetch(endpoint, {
      headers: {
        authorization: 'Bearer ' + record.token,
        'x-studio-runtime-instance': record.instanceId,
      },
      signal: AbortSignal.timeout(1500),
    });
    assert.equal(response.status, 200);
    const identity = await response.json();
    const { protocol, pid, actorId, instanceId, version: runningVersion, build } = record;
    assert.deepEqual(identity, {
      protocol,
      pid,
      actorId,
      instanceId,
      version: runningVersion,
      build,
    });
    process.kill(record.pid, 'SIGTERM');
  } catch (error) {
    if (error instanceof Error && error.code === 'ESRCH') {
      return;
    }

    throw error;
  }

  for (let attempt = 0; attempt < 60; attempt += 1) {
    await delay(50);
    try {
      process.kill(record.pid, 0);
    } catch (error) {
      if (error instanceof Error && error.code === 'ESRCH') {
        return;
      }

      throw error;
    }
  }
  throw new Error('The isolated Studio verification process has not exited.');
}

async function verifyRuntimeHandoff(install, scratch, createClient, transport) {
  const successor = join(scratch, 'successor');
  const data = join(scratch, 'handoff-data');
  const servicePath = join(data, 'service.json');
  const incumbent = createClient('luming-ii-handoff-incumbent');
  const peer = createClient('luming-ii-handoff-peer');
  const incoming = createClient('luming-ii-handoff-successor');
  const resumed = createClient('luming-ii-handoff-reopened-incumbent');
  const { BoardCatalogService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/catalog/service',
  );
  const { BoardSharingService, SharingScope } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/sharing/service',
  );
  const { WhiteboardService } = requireServer(
    '@codexworkbench/luming-studio-ii-contracts/whiteboard/service',
  );
  const listBoards = (client) =>
    client.callTool({ name: 'artifact_list', arguments: { query: 'handoff' } });

  function closePanel(client, sessionId) {
    return client.callTool({
      name: 'studio_app_request',
      arguments: { version: 1, action: 'close', sessionId },
    });
  }

  async function assertHandoffBlocked(message) {
    const unavailable = await listBoards(incoming);
    assert.equal(unavailable.isError, true);
    assert.equal(unavailable.structuredContent.error.code, 'UNAVAILABLE');
    assert.match(unavailable.structuredContent.error.message, message);
  }

  try {
    await cp(install, successor, { recursive: true });
    const successorWeb = join(successor, 'runtime', 'web', 'index.html');
    const marker = '<meta name="studio-handoff-fixture" content="successor">';
    const candidateHtml = (await readFile(successorWeb, 'utf8')).replace(
      '</head>',
      marker + '</head>',
    );
    assert.ok(candidateHtml.includes(marker));
    await writeFile(successorWeb, candidateHtml);
    await Promise.all([
      incumbent.connect(transport(install, data)),
      peer.connect(transport(install, data)),
      incoming.connect(transport(successor, data)),
    ]);
    const [first, second] = await Promise.all([openWorkbench(incumbent), openWorkbench(peer)]);
    const rpc = createAppRpc(incumbent, first);
    const { receipt } = await rpc(BoardCatalogService, BoardCatalogService.method.createBoard, {
      commandId: 'verify-runtime-handoff',
      title: 'Runtime handoff fixture',
    });
    assert.equal(receipt.outcome.case, 'created');

    const recordText = await readFile(servicePath, 'utf8');
    const record = JSON.parse(recordText);
    assert.equal(record.protocol, 1);
    assert.match(record.build, /^[0-9a-f]{64}$/u);
    const { getBoardScene } = WhiteboardService.method;
    assert.equal(
      await privateHttpStatus(record, record.token, getBoardScene, new Uint8Array()),
      400,
    );
    assert.equal(
      await privateHttpStatus(record, record.token, getBoardScene, new Uint8Array(), null),
      401,
    );
    assert.equal(
      await privateHttpStatus(
        record,
        record.token,
        getBoardScene,
        new Uint8Array(),
        'stale-instance',
      ),
      401,
    );
    await assertHandoffBlocked(/打开的 Studio 面板/u);
    assert.ok(!(await closePanel(incumbent, first)).isError);
    await assertHandoffBlocked(/打开的 Studio 面板/u);
    assert.ok(!(await closePanel(peer, second)).isError);
    assert.equal(JSON.parse(await readFile(servicePath, 'utf8')).pid, record.pid);

    const legacyRecord = {
      origin: record.origin,
      token: record.token,
      agentToken: record.agentToken,
      actorId: record.actorId,
      version: record.version,
      pid: record.pid,
    };

    try {
      await writeFile(servicePath, JSON.stringify(legacyRecord));
      await assertHandoffBlocked(/旧版 Studio 后台不支持安全交接/u);
      assert.equal(JSON.parse(await readFile(servicePath, 'utf8')).pid, record.pid);
    } finally {
      await writeFile(servicePath, recordText);
    }

    const transferred = await listBoards(incoming);
    assert.equal(
      transferred.structuredContent.data.artifacts[0]?.id,
      receipt.outcome.value.boardId,
    );
    const replacement = JSON.parse(await readFile(servicePath, 'utf8'));
    assert.equal(replacement.version, record.version);
    assert.notEqual(replacement.instanceId, record.instanceId);
    assert.notEqual(replacement.build, record.build);
    assert.equal((await listBoards(incumbent)).isError, true);
    const superseded = await listBoards(incumbent);
    assert.match(superseded.structuredContent.error.message, /已切换到另一构建/u);
    await resumed.connect(transport(install, data));
    const reopened = await listBoards(resumed);
    assert.match(reopened.structuredContent.error.message, /已切换到另一构建/u);
    assert.equal(JSON.parse(await readFile(servicePath, 'utf8')).pid, replacement.pid);

    const activeSession = await openWorkbench(incoming);
    const nextRpc = createAppRpc(incoming, activeSession);
    const { getBoardSharing, updateBoardSharing } = BoardSharingService.method;
    const { boardId } = receipt.outcome.value;
    await nextRpc(BoardSharingService, updateBoardSharing, {
      boardId,
      commandId: 'verify-handoff-successor-sharing',
      expectedVersion: 0n,
      operation: { case: 'setScope', value: { scope: SharingScope.LOCAL } },
    });
    const { sharing } = await nextRpc(BoardSharingService, getBoardSharing, { boardId });
    const guestPage = await fetch(sharing.memberUrl, { signal: AbortSignal.timeout(5000) });
    assert.equal(guestPage.status, 200);
    assert.ok((await guestPage.text()).includes(marker));
    assert.ok(!(await closePanel(incoming, activeSession)).isError);
  } finally {
    await Promise.all([incumbent.close(), peer.close(), incoming.close(), resumed.close()]);
    await closeProbeBackend(data);
  }
}

async function verifyRuntime() {
  const temp = await realpath(tmpdir());
  const scratch = await mkdtemp(join(temp, 'luming-ii-runtime-check-'));
  const install = join(scratch, 'installed');
  const data = join(scratch, 'data');
  const { Client } = requireServer('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = requireServer('@modelcontextprotocol/sdk/client/stdio.js');
  const createClient = (name) => new Client({ name, version });
  const client = createClient('luming-ii-runtime-smoke');
  const companion = createClient('luming-ii-runtime-companion');
  function transport(root, dataRoot) {
    return new StdioClientTransport({
      command: process.execPath,
      args: [join(root, 'runtime', 'server.mjs'), '--data-root', dataRoot],
      cwd: root,
      stderr: 'inherit',
    });
  }

  try {
    await mkdir(install);
    await cp(runtime, join(install, 'runtime'), { recursive: true });
    await cp(join(pluginRoot, 'assets'), join(install, 'assets'), { recursive: true });
    await cp(join(pluginRoot, 'skills'), join(install, 'skills'), { recursive: true });
    await copyFile(join(pluginRoot, 'plugin.json'), join(install, 'plugin.json'));
    await copyFile(join(pluginRoot, 'mcp.json'), join(install, 'mcp.json'));
    await client.connect(transport(install, data));
    assert.equal(client.getServerVersion()?.name, 'luming-studio-ii');
    assert.equal(client.getServerVersion()?.version, version);
    const boardId = await protocolSmoke(client, data, install);
    assert.ok(boardId);
    const servicePath = join(data, 'service.json');
    const { pid } = JSON.parse(await readFile(servicePath, 'utf8'));
    await companion.connect(transport(install, data));
    const existing = await companion.callTool({
      name: 'artifact_list',
      arguments: { query: 'runtime' },
    });
    assert.equal(existing.structuredContent.data.artifacts[0]?.id, boardId);
    assert.equal(JSON.parse(await readFile(servicePath, 'utf8')).pid, pid);
    await verifyRuntimeHandoff(install, scratch, createClient, transport);
  } finally {
    try {
      await Promise.all([client.close(), companion.close()]);
    } finally {
      const checked = await realpath(scratch);
      assert.equal(dirname(checked), temp);
      assert.match(basename(checked), /^luming-ii-runtime-check-/u);
      await closeProbeBackend(data);
      await rm(checked, { recursive: true, force: true });
    }
  }
}

await buildRuntime();
await verifyRuntime();
console.log('Built and verified the independent Luming Studio II MCP and Web runtime.');
