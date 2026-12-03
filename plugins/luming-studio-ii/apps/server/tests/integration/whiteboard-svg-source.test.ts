import assert from 'node:assert/strict';
import type { MessageInitShape } from '@bufbuild/protobuf';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  BoardEditRejectionReason,
  BoardEditService,
  type EditBoardGeometryRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import {
  BoardExportFormat,
  WhiteboardService,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import { callWhiteboard, importTestArchive } from '../support/whiteboard-client.js';
import { editorId } from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const { editBoardGeometry, editObjectContent } = BoardEditService.method;
const { exportBoard, getBoardScene, getObjectPayloads } = WhiteboardService.method;
const title = '架构图解';
const objectId = 'architecture-diagram';
const geometry = { x: 80, y: 80, width: 1280, height: 720, rotation: 0 };
const source =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect data-studio-id="frontend" width="1280" height="720" fill="#f5f5f5"/><text x="24" y="60">架构图</text></svg>';
const nextSource = source.replace('架构图', '施工图');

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

test.each(['html', 'diagram', 'chart'])(
  'rejects a retired whiteboard object kind (%s)',
  async (kind) => {
    const boardId = await blank();
    const { receipt } = await callWhiteboard(server.address, editorId, editBoardGeometry, {
      boardId,
      commandId: 'retired-kind',
      operation: {
        case: 'create',
        value: { object: { objectId, kind, label: title, geometry } },
      },
    });
    expect(receipt?.outcome).toMatchObject({
      case: 'rejected',
      value: { reason: BoardEditRejectionReason.UNSUPPORTED_KIND },
    });
  },
);

test('keeps the original SVG source and geometry through a ZIP round trip', async () => {
  const boardId = await blank();
  const created = await callWhiteboard(
    server.address,
    editorId,
    editBoardGeometry,
    diagram(boardId, source),
  );
  assert.equal(created.receipt?.outcome.case, 'applied');

  const backup = await callWhiteboard(server.address, editorId, exportBoard, {
    boardId,
    expectedRevision: 1n,
    scope: { case: 'whole', value: {} },
    format: BoardExportFormat.ZIP,
  });
  assert.equal(backup.result.case, 'file');
  const restored = await importTestArchive(
    server.address,
    editorId,
    'import-svg-source',
    backup.result.value.content,
  );

  const scene = await callWhiteboard(server.address, editorId, getBoardScene, {
    boardId: restored,
  });
  expect(scene.scene?.objects).toMatchObject([{ objectId, kind: 'svg', geometry }]);
  const payload = await callWhiteboard(server.address, editorId, getObjectPayloads, {
    boardId: restored,
    objectIds: [objectId],
  });
  expect(payload.results[0]?.result).toMatchObject({
    case: 'payload',
    value: { body: { case: 'svg', value: { source } } },
  });
});
