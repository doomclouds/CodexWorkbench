import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const require = createRequire(new URL('../../server/package.json', import.meta.url));
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { fromBinary, fromJson, toBinary, toJson } = require('@bufbuild/protobuf');
const { BoardEditService } = require('@codexworkbench/luming-studio-ii-contracts/whiteboard/edits');
const { BoardArchiveService } = require('@codexworkbench/luming-studio-ii-contracts/archives/service');
const { FeedbackService } = require('@codexworkbench/luming-studio-ii-contracts/feedback/service');

const [nodeScript, native] = process.argv.slice(2);
assert.ok(nodeScript && native, 'Usage: node read_parity.mjs <runtime/server.mjs> <native executable>');
const runtime = dirname(resolve(nodeScript));
const root = await mkdtemp(join(tmpdir(), 'studio-read-parity-'));
const clients = [];
const svcPath = join(root, 'service.json');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS4sAAAAASUVORK5CYII=';
let compared = 0;

async function client(executable, args) {
  const session = new Client({ name: 'studio-read-parity', version: '1.0.0' });
  const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !key.startsWith('LUMING_STUDIO_II_') && key !== 'NODE_OPTIONS'));
  const transport = new StdioClientTransport({
    command: executable,
    args: [...args, '--data-root', root],
    cwd: dirname(runtime),
    env: { ...environment, LUMING_STUDIO_II_RUNTIME_DIR: runtime, LUMING_STUDIO_II_ACTOR: 'local' },
    stderr: 'inherit',
  });
  clients.push(session);
  await session.connect(transport);
  return session;
}

function call(session, name, args) {
  return session.callTool({ name, arguments: args });
}

function checked(result, label) {
  assert.equal(result.structuredContent?.ok, true, label + ' ' + JSON.stringify(result));
  return result.structuredContent.data;
}

async function compare(name, args, expectedError) {
  const legacy = await call(clients[0], name, args);
  const rust = await call(clients[1], name, args);
  assert.deepEqual(rust.structuredContent, legacy.structuredContent, name + ' payload');
  assert.deepEqual(rust.content, legacy.content, name + ' content');
  assert.equal(Boolean(rust.isError), Boolean(legacy.isError), name + ' error status');
  compared += 1;
  if (expectedError) {
    assert.equal(rust.structuredContent?.error?.code, expectedError, name + ' error code');
    return undefined;
  }

  return checked(rust, name);
}

async function rpc(method, input) {
  const state = JSON.parse(await readFile(svcPath, 'utf8'));
  const request = toBinary(method.input, fromJson(method.input, input));
  const route = '/luming.studio.v1.' + method.parent.name + '/' + method.name;
  const response = await fetch(new URL(route, state.origin), {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + state.token,
      'x-studio-runtime-instance': state.instanceId,
      'content-type': 'application/protobuf',
    },
    body: request,
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(response.ok, true, route + ' ' + response.status);
  return toJson(method.output, fromBinary(method.output, new Uint8Array(await response.arrayBuffer())));
}

async function createObject(boardId, id, kind, initialPayload, height = 100) {
  const result = await rpc(BoardEditService.method.editBoardGeometry, {
    boardId, commandId: 'create-' + id,
    create: {
      object: {
        objectId: id, kind, label: 'Test ' + id,
        geometry: { x: 8, y: 12, width: 100, height, rotation: 0 },
      },
      ...(initialPayload && { initialPayload }),
    },
  });
  assert.ok(result.receipt?.applied, JSON.stringify(result));
}

async function seedContent(boardId, id, patch) {
  const result = await rpc(BoardEditService.method.editObjectContent, {
    boardId, objectId: id, commandId: 'content-' + id, expectedPayloadVersion: '0', ...patch,
  });
  assert.ok(result.receipt?.applied, JSON.stringify(result));
}

async function populate(boardId) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><text>Visible 协作🧪</text><text aria-hidden="true">hidden</text></svg>';
  await createObject(boardId, 'demo-svg', 'svg', { svg: { source: svg } });
  await createObject(boardId, 'demo-doc', 'document');
  await seedContent(boardId, 'demo-doc', { document: {
    title: 'Document',
    schemaVersion: 1,
    blocks: [
      { blockId: 'check-a', type: 'checkListItem', props: { checked: true }, content: [{ type: 'text', text: 'Visible check' }] },
      { blockId: 'check-b', type: 'checkListItem', props: { checked: false }, content: [{ type: 'text', text: 'Unchecked' }] },
    ],
  } });
  await createObject(boardId, 'demo-todo', 'todo');
  await seedContent(boardId, 'demo-todo', { todo: {
    edits: [
      { rename: 'Tasks' },
      { insert: { item: { itemId: 'row-a', text: 'Visible checked task', checked: true }, placement: { append: true } } },
      { insert: { item: { itemId: 'row-b', text: 'Waiting', checked: false }, placement: { append: true } } },
    ],
  } });
  const { asset } = await rpc(BoardArchiveService.method.importBoardAsset, {
    boardId, commandId: 'seed-png', content: png,
  });
  assert.ok(asset, 'valid local PNG');
  const attachment = await rpc(BoardEditService.method.attachBoardImage, {
    boardId, commandId: 'attach-fixture-image', objectId: 'demo-image', displayName: 'Fixture.png',
    geometry: { x: 14, y: 31, width: 52, height: 38 }, content: png,
  });
  assert.ok(attachment.receipt?.applied, JSON.stringify(attachment));
  const feedback = await rpc(FeedbackService.method.applyFeedback, {
    boardId, commandId: 'seed-feedback', create: { text: 'Keep the checked block.', anchor: {
      contentPoint: { objectId: 'demo-doc', u: 0.2, v: 0.3, geometryVersion: '0', payloadVersion: '1',
        document: { blockIds: ['check-a'] } },
    } },
  });
  assert.ok(feedback.receipt?.applied?.threadId, JSON.stringify(feedback));
  return { asset, feedbackId: feedback.receipt.applied.threadId, svg };
}

async function exact(boardId, fixture) {
  const read = (args, error) => compare('artifact_read', { boardId, ...args }, error);
  const summary = await read({ limit: 1 });
  assert.ok(summary.nextCursor);
  await read({ limit: 1, cursor: summary.nextCursor });
  await read({ limit: 1, cursor: summary.nextCursor, type: 'svg' }, 'INVALID_CURSOR');
  await read({ mode: 'region', rect: { x: 12, y: 15, w: 2, h: 3 }, type: 'document' });
  const search = await read({ mode: 'search', query: 'visible', limit: 1 });
  assert.ok(search.nextCursor);
  await read({ mode: 'search', query: 'visible', limit: 1, cursor: search.nextCursor });
  await read({ mode: 'objects', ids: ['demo-doc', 'missing'] });
  await read({ mode: 'units', ids: ['demo-todo', 'missing'] });
  await read({ mode: 'blocks', elementId: 'demo-doc', blockIds: ['check-a', 'missing'] });
  await read({ mode: 'tasks', checked: true, elementId: 'demo-todo' });
  const source = await read({ mode: 'source', elementId: 'demo-svg' });
  assert.equal(source.svg, fixture.svg);
  const document = await read({ mode: 'source', elementId: 'demo-doc' });
  assert.equal(JSON.parse(document.json).payload.document.blocks.length, 2);
  await read({ mode: 'context', feedbackId: fixture.feedbackId });
  await read({ mode: 'context', viewId: 'unseen' }, 'LIVE_CONTEXT_REQUIRED');
  await read({ mode: 'blocks', elementId: 'demo-doc', feedbackId: fixture.feedbackId, blockIds: ['check-b'] }, 'OUT_OF_SCOPE');
  const first = await read({ mode: 'history', limit: 1 });
  await read({ mode: 'history', limit: 1, cursor: first.nextCursor });
  await read({ mode: 'diff', adjacent: true, versionId: first.history[0].id, ids: ['demo-image'] });
  await read({ mode: 'assets' });
  const payload = await read({ mode: 'resource', assetId: fixture.asset.assetId });
  assert.equal(payload.base64, png);
}

async function contexts(boardId, fixture) {
  const context = (args) => compare('artifact_context', { boardId, ...args });
  const overview = await context({ pageSize: 1 });
  await context({ pageSize: 1, cursor: overview.nextCursor });
  await context({ scope: { kind: 'objects', objectIds: ['demo-svg', 'demo-doc', 'demo-todo'] }, include: ['source', 'text', 'structure', 'overview'] });
  const visual = await context({ scope: { kind: 'objects', objectIds: ['demo-image'] }, include: ['image', 'preview'] });
  assert.equal(visual.media.find((item) => item.representation === 'image')?.origin, 'originalImage');
  await context({ sourceRef: { kind: 'feedback', boardId, feedbackThreadId: fixture.feedbackId }, include: ['text', 'structure', 'preview'] });
}

async function liveView(boardId) {
  const session = clients[0];
  const connected = await call(session, 'studio_app_request', { version: 1, action: 'connect', boardId });
  assert.equal(connected.structuredContent?.ok, true);
  const sessionId = connected._meta?.session?.id;
  assert.ok(sessionId);
  const viewId = 'fixture-live-view';
  const state = { boardId, selectedIds: ['demo-doc'], selectedCount: 1, viewport: { x: 17, y: 24, zoom: 1 } };
  const result = await call(session, 'studio_app_request', { version: 1, action: 'view', sessionId, viewId, sequence: 1, state });
  assert.equal(result.structuredContent?.ok, true);
  await compare('artifact_read', { boardId, mode: 'context', viewId });
}

async function clean() {
  await Promise.allSettled(clients.map((session) => session.close()));
  try {
    const service = JSON.parse(await readFile(svcPath, 'utf8'));
    process.kill(service.pid, 'SIGTERM');
    for (let attempt = 0; attempt < 40; attempt++) {
      await wait(50);
      process.kill(service.pid, 0);
    }
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

try {
  const legacy = await client(process.execPath, [resolve(nodeScript)]);
  await client(resolve(native), []);
  const created = checked(await call(legacy, 'artifact_manage', {
    action: 'create', commandId: 'read-parity-board', title: 'Native read parity',
  }), 'board creation');
  const boardId = created.artifact?.id ?? created.board?.id;
  assert.ok(boardId, JSON.stringify(created));
  const fixture = await populate(boardId);
  await exact(boardId, fixture);
  await contexts(boardId, fixture);
  await liveView(boardId);
  process.stdout.write('Both Studio MCP entrypoints matched on ' + compared + ' read requests.\n');
} finally {
  await clean();
}
