import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fromBinary } from '@bufbuild/protobuf';
import {
  BoardArchiveService,
  BoardAssetRejection,
  ImportBoardArchiveResponseSchema,
} from '@codexworkbench/luming-studio-ii-contracts/archives/service';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { FeedbackService } from '@codexworkbench/luming-studio-ii-contracts/feedback/service';
import { BoardEditService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import { BoardHistoryService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/history';
import {
  BoardExportFormat,
  WhiteboardService,
  type ObjectPayloadResult,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import { pngImage, svgImage } from '../fixtures/board-image-bytes.js';
import {
  recreateDeletedAsset,
  rejectArchiveAssetDeletion,
  removedArchiveAsset,
  replaceArchiveAssetBytes,
} from '../support/archive-database.js';
import { grantCatalogEditor } from '../support/catalog-lifecycle-database.js';
import {
  actorHeader,
  callWhiteboard,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const owner = 'asset-owner';
const other = 'different-owner';
const { importBoardAsset, listBoardAssets, deleteBoardAsset } = BoardArchiveService.method;
const { editBoardGeometry, editObjectContent } = BoardEditService.method;

async function board(actorId: string, commandId: string) {
  const { receipt } = await callWhiteboard(
    server.address,
    actorId,
    BoardCatalogService.method.createBoard,
    { commandId, title: 'Board asset tests' },
  );
  assert.equal(receipt?.outcome.case, 'created');

  return receipt.outcome.value.boardId;
}

async function createDocument(boardId: string, objectId: string) {
  const { receipt } = await callWhiteboard(server.address, owner, editBoardGeometry, {
    boardId,
    commandId: 'create-document',
    operation: {
      case: 'create',
      value: {
        object: {
          objectId,
          kind: 'document',
          label: 'Document',
          geometry: { x: 10, y: 10, width: 320, height: 240, rotation: 0 },
        },
        initialPayload: {
          body: { case: 'document', value: { title: 'Document', schemaVersion: 1, blocks: [] } },
        },
      },
    },
  });
  assert.equal(receipt?.outcome.case, 'applied');
}

async function addAsset(boardId: string, commandId: string, actorId = owner) {
  const result = await callWhiteboard(server.address, actorId, importBoardAsset, {
    boardId,
    commandId,
    content: pngImage,
  });
  assert.equal(result.result.case, 'asset');

  return result.result.value;
}

function list(boardId: string, cursor?: string, limit?: number) {
  return callWhiteboard(server.address, owner, listBoardAssets, { boardId, cursor, limit });
}

function remove(boardId: string, assetId: string) {
  return callWhiteboard(server.address, owner, deleteBoardAsset, { boardId, assetId });
}

function readAsset(src: string, actorId = owner, range?: string) {
  return fetch(new URL(src, server.address), {
    headers: { [actorHeader]: actorId, ...(range && { 'x-studio-asset-range': range }) },
    signal: AbortSignal.timeout(5_000),
  });
}

test('returns only authorized local byte ranges without changing ordinary GET', async () => {
  const boardId = await board(owner, 'asset-range');
  const { src } = await addAsset(boardId, 'range-test');
  const part = await readAsset(src, owner, 'bytes=5-24');
  expect(part.status).toBe(206);
  expect(part.headers.get('content-length')).toBe('20');
  expect(part.headers.get('content-range')).toBe('bytes 5-24/' + pngImage.length);
  expect(part.headers.get('cache-control')).toBe('private, no-store');
  expect(new Uint8Array(await part.arrayBuffer())).toEqual(pngImage.slice(5, 25));

  const tail = await readAsset(src, owner, 'bytes=60-1024');
  expect(tail.status).toBe(206);
  expect(new Uint8Array(await tail.arrayBuffer())).toEqual(pngImage.slice(60));
  expect((await readAsset(src, other, 'bytes=5-24')).status).toBe(404);
  for (const range of [
    undefined,
    'bytes=0-1,4-5',
    'bytes=4-3',
    'bytes=1000-1400',
    'bytes=0-99999',
  ]) {
    const full = await readAsset(src, owner, range);
    expect(full.status).toBe(200);
    expect(full.headers.has('content-range')).toBe(false);
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(pngImage);
  }
});

test('checks the board revision and current access before serving guarded byte windows', async () => {
  const boardId = await board(owner, 'asset-snapshot');
  const { src } = await addAsset(boardId, 'range-revision');
  const guarded = (actor: string, revision: string, path = src) =>
    fetch(new URL(path, server.address), {
      headers: {
        [actorHeader]: actor,
        'x-studio-asset-range': 'bytes=10-19',
        'x-studio-asset-revision': revision,
      },
    });
  const first = await readAsset(src, owner, 'bytes=0-9');
  expect(first.headers.has('x-studio-asset-revision')).toBe(false);
  expect(new Uint8Array(await first.arrayBuffer())).toEqual(pngImage.slice(0, 10));
  const next = await guarded(owner, '0');
  expect(next.status).toBe(206);
  expect(next.headers.get('x-studio-asset-revision')).toBe('0');
  expect(new Uint8Array(await next.arrayBuffer())).toEqual(pngImage.slice(10, 20));
  expect((await guarded(owner, '1')).status).toBe(412);
  expect((await guarded(other, '1')).status).toBe(403);
  expect((await guarded(owner, '1', src + '-missing')).status).toBe(412);
  expect((await guarded(owner, '0', src + '-missing')).status).toBe(404);
  expect((await guarded(owner, 'bad')).status).toBe(400);
});

test('invalidates a byte window when another connection replaces the same asset', async () => {
  const boardId = await board(owner, 'range-replaced');
  const { src, assetId } = await addAsset(boardId, 'range-replaced');
  const first = await readAsset(src, owner, 'bytes=0-9');
  expect(new Uint8Array(await first.arrayBuffer())).toEqual(pngImage.slice(0, 10));
  replaceArchiveAssetBytes(server.databasePath, boardId, assetId, pngImage.length);
  const replaced = await readAsset(src, owner, 'bytes=10-19');
  expect(new Uint8Array(await replaced.arrayBuffer())).toEqual(new Uint8Array(10));
  expect((await readAsset(src, other, 'bytes=10-19')).status).toBe(404);
  await remove(boardId, assetId);
  expect((await readAsset(src, owner, 'bytes=10-19')).status).toBe(404);
});

test('rechecks guarded asset reads across consecutive windows and external replacement', async () => {
  const boardId = await board(owner, 'range-continuation');
  const { src, assetId } = await addAsset(boardId, 'range-continuation');
  const page = 12 * 1024;
  const length = 160 * page + 19;
  replaceArchiveAssetBytes(server.databasePath, boardId, assetId, length);
  const read = (index: number, actor = owner, revision = '0') =>
    fetch(new URL(src, server.address), {
      headers: {
        [actorHeader]: actor,
        'x-studio-asset-range': 'bytes=' + index * page + '-' + ((index + 1) * page - 1),
        'x-studio-asset-revision': revision,
      },
      signal: AbortSignal.timeout(5000),
    });

  for (const index of [0, 31, 32, 33, 159, 160]) {
    const response = await read(index);
    const start = index * page;
    const end = Math.min(length, start + page);
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe(
      'bytes ' + start + '-' + (end - 1) + '/' + length,
    );
    expect((await response.arrayBuffer()).byteLength).toBe(end - start);
  }
  async function startContinuation() {
    const response = await read(32);
    expect(response.status).toBe(206);
    expect((await response.arrayBuffer()).byteLength).toBe(page);
  }

  await startContinuation();
  expect((await read(96, other)).status).toBe(403);
  await startContinuation();
  expect((await read(96, owner, '1')).status).toBe(412);
  await startContinuation();
  replaceArchiveAssetBytes(server.databasePath, boardId, assetId, 96 * page + 11);
  const tail = await read(96);
  expect(tail.status).toBe(206);
  expect((await tail.arrayBuffer()).byteLength).toBe(11);
});

test('invalidates a byte window on same-connection delete and recreation with the same id', async () => {
  const boardId = await board(owner, 'range-recreated');
  const { src, assetId } = await addAsset(boardId, 'range-recreated');
  recreateDeletedAsset(server.databasePath);
  const first = await readAsset(src, owner, 'bytes=0-9');
  expect(new Uint8Array(await first.arrayBuffer())).toEqual(pngImage.slice(0, 10));
  expect((await remove(boardId, assetId)).result.case).toBe('removed');
  const recreated = await readAsset(src, owner, 'bytes=0-9');
  expect(new Uint8Array(await recreated.arrayBuffer())).toEqual(new Uint8Array(10));
});

test('clips jumps in both directions and keeps small whole assets intact', async () => {
  const boardId = await board(owner, 'asset-jumps');
  const { src } = await addAsset(boardId, 'jump-test');
  for (const start of [12, 40, 6, 25, 0]) {
    const response = await readAsset(src, owner, 'bytes=' + start + '-' + (start + 6));
    expect(response.status).toBe(206);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pngImage.slice(start, start + 7));
  }
  const full = await readAsset(src, owner, 'bytes=0-12287');
  expect(full.status).toBe(200);
  expect(new Uint8Array(await full.arrayBuffer())).toEqual(pngImage);
});

test('preserves whole-document SVG processing on a local asset range request', async () => {
  const boardId = await board(owner, 'svg-range');
  const imported = await callWhiteboard(server.address, owner, importBoardAsset, {
    boardId,
    commandId: 'ranged-vector',
    content: svgImage(24000),
  });
  assert.equal(imported.result.case, 'asset');
  const { src } = imported.result.value;
  const full = await readAsset(src);
  const requested = await readAsset(src, owner, 'bytes=0-15');
  expect(requested.status).toBe(200);
  expect(requested.headers.get('content-type')).toBe('image/svg+xml');
  expect(await requested.text()).toBe(await full.text());
});

test('paginates only the active owner’s own board assets and keeps stable import identity', async () => {
  const boardId = await board(owner, 'owner-board');
  const foreignBoard = await board(other, 'foreign-board');
  grantCatalogEditor(server.databasePath, boardId, other);
  const first = await addAsset(boardId, 'one');
  const second = await addAsset(boardId, 'two');
  const foreign = await addAsset(foreignBoard, 'three', other);
  expect(await addAsset(boardId, 'one')).toEqual(first);
  expect(
    (
      await callWhiteboard(server.address, owner, importBoardAsset, {
        boardId,
        commandId: 'one',
        content: svgImage(220),
      })
    ).result,
  ).toEqual({ case: 'rejected', value: BoardAssetRejection.COMMAND_ID_REUSE });
  expect(first).toMatchObject({ mediaType: 'image/png', byteLength: pngImage.byteLength });
  expect(first.src).toBe(`/studio-archive-assets/${boardId}/${first.assetId}`);
  expect(foreign.src).not.toBe(first.src);
  expect((await readAsset(first.src)).status).toBe(200);
  expect((await readAsset(first.src, other)).status).toBe(200);
  expect((await readAsset(foreign.src)).status).toBe(404);

  const page = await list(boardId, undefined, 1);
  expect(page.assets).toHaveLength(1);
  expect(page.nextCursor).toBe(page.assets[0]?.assetId);
  const tail = await list(boardId, page.nextCursor, 1);
  expect(tail.nextCursor).toBeUndefined();
  expect([...page.assets, ...tail.assets]).toEqual(
    [first, second].sort((left, right) => left.assetId.localeCompare(right.assetId)),
  );
  expect(
    (await sendWhiteboardRequest(server.address, other, listBoardAssets, { boardId })).status,
  ).toBe(403);
  expect(
    (await sendWhiteboardRequest(server.address, owner, listBoardAssets, { boardId: foreignBoard }))
      .status,
  ).toBe(403);
  expect(
    (
      await sendWhiteboardRequest(server.address, owner, listBoardAssets, {
        boardId,
        cursor: '../asset',
      })
    ).status,
  ).toBe(400);
  expect(
    (await sendWhiteboardRequest(server.address, owner, listBoardAssets, { boardId, limit: 101 }))
      .status,
  ).toBe(400);
  expect(
    (
      await sendWhiteboardRequest(server.address, other, importBoardAsset, {
        boardId,
        commandId: 'denied',
        content: pngImage,
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await sendWhiteboardRequest(server.address, other, deleteBoardAsset, {
        boardId,
        assetId: first.assetId,
      })
    ).status,
  ).toBe(403);
});

test('rejects unsafe media and removes only unused assets from the active catalog', async () => {
  const boardId = await board(owner, 'asset-cleanup');
  const invalid = await callWhiteboard(server.address, owner, importBoardAsset, {
    boardId,
    commandId: 'html-media',
    content: new TextEncoder().encode('<html><script>alert(1)</script></html>'),
  });
  expect(invalid.result).toEqual({ case: 'rejected', value: BoardAssetRejection.INVALID_MEDIA });
  const asset = await addAsset(boardId, 'unused');
  await server.restart();
  expect((await list(boardId)).assets).toEqual([asset]);
  expect((await remove(boardId, asset.assetId)).result).toEqual({
    case: 'removed',
    value: asset.assetId,
  });
  expect((await remove(boardId, asset.assetId)).result).toEqual({
    case: 'removed',
    value: asset.assetId,
  });
  expect((await remove(boardId, 'absent')).result).toEqual({
    case: 'rejected',
    value: BoardAssetRejection.NOT_FOUND,
  });
  expect((await list(boardId)).assets).toEqual([]);
  expect(removedArchiveAsset(server.databasePath, boardId, asset.assetId)).toBe(true);
  expect((await readAsset(asset.src)).status).toBe(404);
  const replay = await callWhiteboard(server.address, owner, importBoardAsset, {
    boardId,
    commandId: 'unused',
    content: pngImage,
  });
  expect(replay.result).toEqual({ case: 'rejected', value: BoardAssetRejection.NOT_FOUND });
});

test('serves detected video bytes and enforces the media request budget', async () => {
  const boardId = await board(owner, 'media-formats');
  const content = new Uint8Array(
    await readFile(new URL('../fixtures/blue-frame.webm', import.meta.url)),
  );
  const { result } = await callWhiteboard(server.address, owner, importBoardAsset, {
    boardId,
    commandId: 'video',
    content,
  });
  assert.equal(result.case, 'asset');
  expect(result.value).toMatchObject({ mediaType: 'video/webm', byteLength: content.byteLength });
  const media = await readAsset(result.value.src);
  expect(media.headers.get('content-type')).toBe('video/webm');
  expect(new Uint8Array(await media.arrayBuffer())).toEqual(content);
  const tooLarge = await callWhiteboard(server.address, owner, importBoardAsset, {
    boardId,
    commandId: 'oversized',
    content: new Uint8Array(20 * 1024 * 1024 + 1),
  });
  expect(tooLarge.result).toEqual({ case: 'rejected', value: BoardAssetRejection.TOO_LARGE });
  expect((await list(boardId)).assets).toEqual([result.value]);
});

test('rolls back the recycle copy if removal fails before commit', async () => {
  const boardId = await board(owner, 'rollback');
  const asset = await addAsset(boardId, 'rollback-media');
  rejectArchiveAssetDeletion(server.databasePath);
  const first = await readAsset(asset.src, owner, 'bytes=0-9');
  expect(new Uint8Array(await first.arrayBuffer())).toEqual(pngImage.slice(0, 10));

  const result = await sendWhiteboardRequest(server.address, owner, deleteBoardAsset, {
    boardId,
    assetId: asset.assetId,
  });
  expect(result.status).toBe(500);
  expect(server.errors[0]).toMatchObject({ message: 'Injected archive asset deletion failure' });
  const rolledBack = await readAsset(asset.src, owner, 'bytes=10-19');
  expect(new Uint8Array(await rolledBack.arrayBuffer())).toEqual(pngImage.slice(10, 20));
  expect((await list(boardId)).assets).toEqual([asset]);
  expect((await readAsset(asset.src)).status).toBe(200);
  expect(removedArchiveAsset(server.databasePath, boardId, asset.assetId)).toBe(false);
});

test('preserves active document, historical document and feedback references', async () => {
  const boardId = await board(owner, 'retained-references');
  const objectId = 'document-object';
  const asset = await addAsset(boardId, 'document-media');
  await createDocument(boardId, objectId);
  const { receipt } = await callWhiteboard(server.address, owner, editObjectContent, {
    boardId,
    objectId,
    commandId: 'add-media-reference',
    expectedPayloadVersion: 0n,
    edit: {
      case: 'document',
      value: {
        title: 'Document',
        schemaVersion: 1,
        blocks: [{ blockId: 'media', type: 'image', props: { url: asset.src } }],
      },
    },
  });
  expect(receipt?.outcome.case).toBe('applied');
  expect((await remove(boardId, asset.assetId)).result).toEqual({
    case: 'rejected',
    value: BoardAssetRejection.REFERENCE_IN_USE,
  });
  const { receipt: cleared } = await callWhiteboard(server.address, owner, editObjectContent, {
    boardId,
    objectId,
    commandId: 'clear-media-reference',
    expectedPayloadVersion: 1n,
    edit: { case: 'document', value: { title: 'Document', schemaVersion: 1, blocks: [] } },
  });
  assert.equal(cleared?.outcome.case, 'applied');
  expect((await remove(boardId, asset.assetId)).result).toEqual({
    case: 'rejected',
    value: BoardAssetRejection.REFERENCE_IN_USE,
  });
  const feedback = await addAsset(boardId, 'feedback-media');
  const { receipt: thread } = await callWhiteboard(
    server.address,
    owner,
    FeedbackService.method.applyFeedback,
    {
      boardId,
      commandId: 'create-media-note',
      operation: {
        case: 'create',
        value: {
          text: 'Media: ' + feedback.src,
          anchor: { target: { case: 'boardPoint', value: { x: 10, y: 10 } } },
        },
      },
    },
  );
  assert.equal(thread?.outcome.case, 'applied');
  expect((await remove(boardId, feedback.assetId)).result).toEqual({
    case: 'rejected',
    value: BoardAssetRejection.REFERENCE_IN_USE,
  });
  expect((await readAsset(asset.src)).status).toBe(200);
  expect((await readAsset(feedback.src)).status).toBe(200);
});

test('preserves a longer URL-like example through copy and backup without retaining the shorter asset', async () => {
  const boardId = await board(owner, 'asset-in-example');
  const objectId = 'document-object';
  const original = await addAsset(boardId, 'shorter-asset');
  const example = original.src + '-example';
  await createDocument(boardId, objectId);
  const { receipt } = await callWhiteboard(server.address, owner, editObjectContent, {
    boardId,
    objectId,
    commandId: 'write-example',
    expectedPayloadVersion: 0n,
    edit: {
      case: 'document',
      value: {
        title: 'Document',
        schemaVersion: 1,
        blocks: [
          {
            blockId: 'longer-link',
            type: 'paragraph',
            content: { kind: { case: 'stringValue', value: example } },
          },
          {
            blockId: 'literal-link',
            type: 'codeBlock',
            content: { kind: { case: 'stringValue', value: original.src } },
          },
          {
            blockId: 'plain-link',
            type: 'paragraph',
            content: { kind: { case: 'stringValue', value: original.src } },
          },
        ],
      },
    },
  });
  assert.equal(receipt?.outcome.case, 'applied');

  const copy = await callWhiteboard(
    server.address,
    owner,
    BoardCatalogService.method.duplicateBoard,
    {
      sourceBoardId: boardId,
      commandId: 'copy-example',
    },
  );
  const copied = copy.receipt?.outcome;
  assert.equal(copied?.case, 'created');
  const copiedId = copied.value.boardId;
  const examples = [example, original.src, original.src];
  await assertExamples(copiedId, objectId, examples);
  const paste = await callWhiteboard(server.address, owner, editBoardGeometry, {
    boardId: copiedId,
    commandId: 'paste-example',
    operation: {
      case: 'paste',
      value: {
        sourceBoardId: boardId,
        sourceRevision: 2n,
        targets: [{ sourceObjectId: objectId, objectId: 'pasted-example' }],
        delta: { dx: 10, dy: 10 },
      },
    },
  });
  assert.equal(paste.receipt?.outcome.case, 'applied');
  await assertExamples(copiedId, 'pasted-example', examples);

  const { receipt: feedback } = await callWhiteboard(
    server.address,
    owner,
    FeedbackService.method.applyFeedback,
    {
      boardId,
      commandId: 'review-the-example',
      operation: {
        case: 'create',
        value: {
          text: 'Check this example.',
          anchor: {
            target: {
              case: 'contentPoint',
              value: {
                objectId,
                u: 0.5,
                v: 0.5,
                geometryVersion: 0n,
                payloadVersion: 1n,
                content: { case: 'document', value: { blockIds: ['plain-link'] } },
              },
            },
          },
        },
      },
    },
  );
  assert.equal(feedback?.outcome.case, 'applied');

  const restoredWithLiveAsset = await backupAndImport(boardId, 2n, 'restore-with-live-asset');
  await assertExamples(restoredWithLiveAsset, objectId, examples);
  expect((await list(restoredWithLiveAsset)).assets).toEqual([]);

  const cleared = await callWhiteboard(server.address, owner, editObjectContent, {
    boardId,
    objectId,
    commandId: 'clear-examples',
    expectedPayloadVersion: 1n,
    edit: { case: 'document', value: { title: 'Document', schemaVersion: 1, blocks: [] } },
  });
  assert.equal(cleared.receipt?.outcome.case, 'applied');

  expect((await remove(boardId, original.assetId)).result).toEqual({
    case: 'removed',
    value: original.assetId,
  });
  const restored = await backupAndImport(boardId, 3n, 'restore-example');
  const { results } = await callWhiteboard(
    server.address,
    owner,
    BoardHistoryService.method.getBoardVersionPayloads,
    { boardId: restored, objectIds: [objectId], revision: 2n },
  );
  assertExampleBlocks(results[0]?.result, examples);
  const { threads } = await callWhiteboard(
    server.address,
    owner,
    FeedbackService.method.listThreads,
    {
      boardId: restored,
    },
  );
  expect(threads[0]?.anchor?.frozenExcerpt).toBe(original.src);
});

async function backupAndImport(boardId: string, revision: bigint, commandId: string) {
  const backup = await callWhiteboard(server.address, owner, WhiteboardService.method.exportBoard, {
    boardId,
    expectedRevision: revision,
    format: BoardExportFormat.ZIP,
    scope: { case: 'whole', value: {} },
  });
  assert.equal(backup.result.case, 'file');
  const response = await fetch(
    new URL('/' + BoardArchiveService.typeName + '/ImportBoardArchive', server.address),
    {
      method: 'POST',
      headers: {
        [actorHeader]: owner,
        'content-type': 'application/zip',
        'x-studio-command-id': commandId,
      },
      body: new Uint8Array(backup.result.value.content),
      signal: AbortSignal.timeout(5_000),
    },
  );
  assert.equal(response.status, 200);
  const restored = fromBinary(
    ImportBoardArchiveResponseSchema,
    new Uint8Array(await response.arrayBuffer()),
  ).receipt?.outcome;
  const reason = restored?.case === 'rejected' ? String(restored.value.reason) : undefined;
  assert.equal(restored?.case, 'imported', reason);
  return restored.value.boardId;
}

async function assertExamples(boardId: string, objectId: string, examples: readonly string[]) {
  const { results } = await callWhiteboard(
    server.address,
    owner,
    WhiteboardService.method.getObjectPayloads,
    {
      boardId,
      objectIds: [objectId],
    },
  );
  assertExampleBlocks(results[0]?.result, examples);
}

function assertExampleBlocks(
  result: ObjectPayloadResult['result'] | undefined,
  examples: readonly string[],
) {
  assert.ok(result?.case === 'payload' && result.value.body.case === 'document');
  expect(result.value.body.value.blocks.map((block) => block.content?.kind)).toEqual(
    examples.map((value) => ({ case: 'stringValue', value })),
  );
}

test('retains feedback assets across a backup without changing URL examples', async () => {
  const boardId = await board(owner, 'backup-feedback-asset');
  const feedbackAsset = await addAsset(boardId, 'for-feedback');
  const example = feedbackAsset.src + '-example';
  const feedbackText = (src: string) => `See ${src} or ${example}.`;
  const { receipt: feedback } = await callWhiteboard(
    server.address,
    owner,
    FeedbackService.method.applyFeedback,
    {
      boardId,
      commandId: 'feedback-with-asset',
      operation: {
        case: 'create',
        value: {
          text: feedbackText(feedbackAsset.src),
          anchor: { target: { case: 'boardPoint', value: { x: 5, y: 5 } } },
        },
      },
    },
  );
  assert.equal(feedback?.outcome.case, 'applied');
  expect((await remove(boardId, feedbackAsset.assetId)).result).toEqual({
    case: 'rejected',
    value: BoardAssetRejection.REFERENCE_IN_USE,
  });

  const restored = await backupAndImport(boardId, 0n, 'restore-feedback-asset');
  const restoredSource = `/studio-archive-assets/${restored}/${feedbackAsset.assetId}`;
  const { threads } = await callWhiteboard(
    server.address,
    owner,
    FeedbackService.method.listThreads,
    {
      boardId: restored,
    },
  );
  expect(threads[0]?.first?.text).toBe(feedbackText(restoredSource));
  expect((await readAsset(restoredSource)).status).toBe(200);
});
