import assert from 'node:assert/strict';
import { toJson, type MessageInitShape } from '@bufbuild/protobuf';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  BoardEditRejectionReason,
  BoardEditService,
  type EditBoardGeometryRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import { BoardHistoryService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/history';
import { EmbedPayloadSchema } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/payload';
import {
  BoardExportFormat,
  WhiteboardService,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import { legacyEmbedBackup } from '../support/backup-restoration-database.js';
import { grantCatalogEditor } from '../support/catalog-lifecycle-database.js';
import {
  callWhiteboard,
  importTestArchive,
  sendWhiteboardRequest,
} from '../support/whiteboard-client.js';
import { editorId, teammateId } from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const { editBoardGeometry, editObjectContent } = BoardEditService.method;
const { exportBoard, getBoardScene, getConvertedEmbedSource, getObjectPayloads } =
  WhiteboardService.method;
const title = '架构图解';
const objectId = 'architecture-diagram';
const geometry = { x: 80, y: 80, width: 1280, height: 720, rotation: 0 };
const source =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect data-studio-id="frontend" width="1280" height="720" fill="#f5f5f5"/><text x="24" y="60">架构图</text></svg>';
const nextSource = source.replace('架构图', '施工图');
const legacy = {
  title,
  html: '<p data-studio-id="source">Archived diagram</p>',
  sourceRevision: '7',
  state: { step: 3 },
};

async function blank() {
  const { receipt } = await callWhiteboard(
    server.address,
    editorId,
    BoardCatalogService.method.createBoard,
    {
      commandId: 'create-empty-svg-board',
      title: '空白板',
    },
  );
  assert.equal(receipt?.outcome.case, 'created');

  return receipt.outcome.value.boardId;
}

function diagram(
  boardId: string,
  markup?: string,
): MessageInitShape<typeof EditBoardGeometryRequestSchema> {
  return {
    boardId,
    commandId: 'create-svg-diagram',
    operation: {
      case: 'create',
      value: {
        object: { objectId, kind: 'svg', label: title, geometry },
        initialPayload:
          markup === undefined ? undefined : { body: { case: 'svg', value: { source: markup } } },
      },
    },
  };
}

test('creates a source SVG, restarts and replays the same receipt, and protects an edit with CAS', async () => {
  const boardId = await blank();
  const request = diagram(boardId, source);
  const saved = await callWhiteboard(server.address, editorId, editBoardGeometry, request);
  assert.equal(saved.receipt?.outcome.case, 'applied');
  expect(saved.receipt.outcome.value.changedObjects).toMatchObject([
    { kind: 'svg', payloadVersion: 0n },
  ]);
  expect(saved.receipt.outcome.value.boardRevision).toBe(1n);

  await server.restart();
  const repeated = await callWhiteboard(server.address, editorId, editBoardGeometry, request);
  expect(repeated).toEqual(saved);

  const { results } = await callWhiteboard(server.address, editorId, getObjectPayloads, {
    boardId,
    objectIds: [objectId],
  });
  expect(results[0]?.result).toMatchObject({
    case: 'payload',
    value: { payloadVersion: 0n, body: { case: 'svg', value: { source } } },
  });

  const initialPng = await callWhiteboard(server.address, editorId, exportBoard, {
    boardId,
    expectedRevision: 1n,
    scope: { case: 'whole', value: {} },
    format: BoardExportFormat.PNG,
  });
  assert.equal(initialPng.result.case, 'file');
  const initialPixels = initialPng.result.value.content;

  const edit = {
    boardId,
    commandId: 'save-svg-source',
    objectId,
    expectedPayloadVersion: 0n,
    edit: { case: 'svgSource', value: { source: nextSource } } as const,
  };
  const edited = await callWhiteboard(server.address, editorId, editObjectContent, edit);
  assert.equal(edited.receipt?.outcome.case, 'applied');
  expect(edited.receipt.outcome.value.changedObjects).toMatchObject([
    { objectId, geometry, geometryVersion: 0n, payloadVersion: 1n },
  ]);
  const conflict = await callWhiteboard(server.address, editorId, editObjectContent, {
    ...edit,
    commandId: 'stale-svg-source',
  });
  expect(conflict.receipt?.outcome).toMatchObject({ case: 'conflict' });

  for (const format of [BoardExportFormat.SVG, BoardExportFormat.PNG, BoardExportFormat.HTML]) {
    const file = await callWhiteboard(server.address, editorId, exportBoard, {
      boardId,
      expectedRevision: 2n,
      scope: { case: 'whole', value: {} },
      format,
    });
    assert.equal(file.result.case, 'file');
    if (format === BoardExportFormat.PNG) {
      expect(file.result.value.content).not.toEqual(initialPixels);
    } else {
      const markup = new TextDecoder().decode(file.result.value.content);
      expect(markup).toContain('data:image/svg+xml');
      expect(markup).not.toMatch(/<iframe\b|<script\b/u);
    }
  }
});

test.each([
  undefined,
  ' ',
  '<svg><script/></svg>',
  '<svg><image href="https://example.invalid/image.png"/></svg>',
])('rejects invalid or active SVG source on creation (%s)', async (invalid) => {
  const boardId = await blank();
  const { receipt } = await callWhiteboard(
    server.address,
    editorId,
    editBoardGeometry,
    diagram(boardId, invalid),
  );
  expect(receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.INVALID_EDIT },
  });
  const { scene } = await callWhiteboard(server.address, editorId, getBoardScene, { boardId });
  expect(scene).toMatchObject({ boardRevision: 0n, objects: [] });
});

test('declines creating legacy embedded HTML on a new whiteboard', async () => {
  const boardId = await blank();
  const { receipt } = await callWhiteboard(server.address, editorId, editBoardGeometry, {
    boardId,
    commandId: 'legacy-create',
    operation: {
      case: 'create',
      value: {
        object: { objectId, kind: 'html', label: title, geometry },
        initialPayload: { body: { case: 'embed', value: { title, html: legacy.html } } },
      },
    },
  });
  expect(receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.UNSUPPORTED_KIND },
  });
});

test('converts a real legacy archive in place and restores its original HTML and state beyond history retention', async () => {
  const archive = await legacyEmbedBackup({ objectId, ...legacy });
  const boardId = await importTestArchive(
    server.address,
    editorId,
    'import-legacy-to-convert',
    archive,
  );
  grantCatalogEditor(server.databasePath, boardId, teammateId);
  const before = await callWhiteboard(server.address, editorId, getBoardScene, { boardId });
  const original = before.scene?.objects[0];
  assert.ok(original?.kind === 'html' && original.objectId === objectId);
  const value = { source, expectedGeometryVersion: 0n, expectedSourceRevision: 7n };
  const input = {
    boardId,
    commandId: 'owner-convert-embed',
    objectId,
    expectedPayloadVersion: 0n,
    edit: { case: 'convertEmbedToSvg', value } as const,
  };

  const forbidden = await callWhiteboard(server.address, teammateId, editObjectContent, input);
  expect(forbidden.receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.FORBIDDEN },
  });
  const stale = await callWhiteboard(server.address, editorId, editObjectContent, {
    ...input,
    commandId: 'stale-source-conversion',
    edit: { case: 'convertEmbedToSvg', value: { ...value, expectedSourceRevision: 6n } },
  });
  expect(stale.receipt?.outcome).toMatchObject({ case: 'conflict' });

  const accepted = await callWhiteboard(server.address, editorId, editObjectContent, input);
  assert.equal(accepted.receipt?.outcome.case, 'applied');
  const { boardRevision: conversionRevision, changedObjects } = accepted.receipt.outcome.value;
  assert.ok(conversionRevision !== undefined);
  expect(changedObjects).toMatchObject([
    { objectId, label: title, kind: 'svg', geometry: original.geometry },
  ]);
  const query = { boardId, objectId, conversionRevision };
  const privateRead = await sendWhiteboardRequest(
    server.address,
    teammateId,
    getConvertedEmbedSource,
    query,
  );
  expect(privateRead.status).toBe(403);

  for (let iteration = 1; iteration <= 200; iteration++) {
    const continued = await callWhiteboard(server.address, editorId, editObjectContent, {
      boardId,
      objectId,
      commandId: 'later-svg-edits-' + iteration,
      expectedPayloadVersion: BigInt(iteration),
      edit: {
        case: 'svgSource',
        value: { source: source.replace('架构图', '架构图 ' + iteration) },
      },
    });
    assert.equal(continued.receipt?.outcome.case, 'applied');
  }
  const versions = await callWhiteboard(
    server.address,
    editorId,
    BoardHistoryService.method.listBoardVersions,
    { boardId, limit: 200 },
  );
  expect(versions.versions.every((v) => (v.revision ?? 0n) > conversionRevision)).toBe(true);

  await server.restart();
  const preserved = await callWhiteboard(server.address, editorId, getConvertedEmbedSource, query);
  assert.ok(preserved.embed);
  expect(preserved).toMatchObject({
    objectId,
    conversionRevision,
    payloadVersion: 0n,
    sourceRevision: 7n,
  });
  expect(toJson(EmbedPayloadSchema, preserved.embed)).toEqual(legacy);

  const backup = await callWhiteboard(server.address, editorId, exportBoard, {
    boardId,
    expectedRevision: conversionRevision + 200n,
    scope: { case: 'whole', value: {} },
    format: BoardExportFormat.ZIP,
  });
  assert.equal(backup.result.case, 'file');
  const restored = await importTestArchive(
    server.address,
    editorId,
    'import-archived-converted-source',
    backup.result.value.content,
  );
  const restoredSource = await callWhiteboard(server.address, editorId, getConvertedEmbedSource, {
    ...query,
    boardId: restored,
  });
  expect(restoredSource).toEqual(preserved);
  const restoredSvg = await callWhiteboard(server.address, editorId, getObjectPayloads, {
    boardId: restored,
    objectIds: [objectId],
  });
  expect(restoredSvg.results[0]?.result).toMatchObject({
    case: 'payload',
    value: { body: { case: 'svg', value: { source: source.replace('架构图', '架构图 200') } } },
  });
}, 12_000);
