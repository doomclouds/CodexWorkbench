import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardEditRejectionReason,
  BoardEditService,
  type EditObjectContentRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import { BoardHistoryService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/history';
import type { BoardScene } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/scene';
import { WhiteboardService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import { callWhiteboard } from '../support/whiteboard-client.js';
import {
  documentId,
  editorId,
  lockedId,
  mainBoardId,
  shapeId,
  viewerId,
} from '../support/whiteboard-database.js';
import {
  assetPath,
  imageId,
  legacyStickerId,
  lockedImageId,
  metadataConnectorId,
  metadataConnectorLabel,
  readRetiredEmbedRows,
  retiredEmbedId,
  seedMetadataConnector,
  seedNativeObjects,
  seedRetiredEmbedObject,
  stickerId,
  tableId,
} from '../support/whiteboard-native-content-fixture.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

type ContentRequest = MessageInitShape<typeof EditObjectContentRequestSchema>;
type ContentEdit = ContentRequest['edit'];

const server = useWhiteboardTestServer();
const { editObjectContent, reverseBoardEdit } = BoardEditService.method;
const { getBoardScene, getObjectPayloads, moveObjects } = WhiteboardService.method;
const { getBoardVersionPayloads, getBoardVersionScene } = BoardHistoryService.method;
const originalWidth = 480;
const initialColumns = ['col-1', 'col-2'];
const extendedColumns = [...initialColumns, 'col-3'];

function editContent(objectId: string, commandId: string, version: bigint, edit: ContentEdit) {
  return callWhiteboard(server.address, editorId, editObjectContent, {
    boardId: mainBoardId,
    objectId,
    commandId,
    expectedPayloadVersion: version,
    edit,
  });
}

function readPayload(objectId: string) {
  return callWhiteboard(server.address, viewerId, getObjectPayloads, {
    boardId: mainBoardId,
    objectIds: [objectId],
  });
}

function connectorText(text: string, payloadVersion: bigint) {
  return {
    objectId: metadataConnectorId,
    result: { case: 'payload', value: { payloadVersion, body: { case: 'text', value: { text } } } },
  };
}

async function expectMetadataConnector(revision: bigint) {
  const { results } = await readPayload(metadataConnectorId);
  expect(results[0]?.result.case).toBe('unavailable');
  const { scene } = await callWhiteboard(server.address, viewerId, getBoardScene, {
    boardId: mainBoardId,
  });
  expect(scene?.boardRevision).toBe(revision);
  const connector = scene?.objects.find(({ objectId }) => objectId === metadataConnectorId);
  expect(connector).toMatchObject({
    kind: 'connector',
    label: metadataConnectorLabel,
  });
  expect(connector?.payloadVersion).toBeUndefined();
}

function expectNativeScene(scene: BoardScene | undefined, revision: bigint, shapeX: number) {
  expect(scene?.boardRevision).toBe(revision);
  expect(scene?.objects.map(({ objectId }) => objectId)).toEqual([
    shapeId,
    documentId,
    lockedId,
    metadataConnectorId,
  ]);
  expect(scene?.objects[0]?.geometry?.x).toBe(shapeX);
  const detail = scene?.objects[3]?.geometryDetail;
  expect(detail).toMatchObject({
    case: 'connector',
    value: {
      start: { point: { x: 12, y: 28 } },
      end: { attachment: { objectId: lockedId } },
    },
  });

  if (detail?.case !== 'connector') {
    throw new Error('Expected the surviving connector.');
  }

  expect(detail.value.start?.attachment).toBeUndefined();
}

test.each(['html', 'diagram', 'chart'] as const)(
  'omits a stored %s object and its attachment from live and historical reads',
  async (kind) => {
    seedRetiredEmbedObject(server.databasePath, kind);
    const before = readRetiredEmbedRows(server.databasePath);
    expect(before).toMatchObject({ kind, body_kind: 'embed' });

    const boardId = mainBoardId;
    const { receipt } = await callWhiteboard(server.address, editorId, moveObjects, {
      boardId,
      commandId: 'move-after-retired-object',
      targets: [{ objectId: shapeId, expectedGeometryVersion: 0n }],
      delta: { dx: 50, dy: 0 },
    });
    expect(receipt?.outcome.case).toBe('applied');

    const live = await callWhiteboard(server.address, viewerId, getBoardScene, { boardId });
    expectNativeScene(live.scene, 1n, 66);
    const revision = 0n;
    const archived = await callWhiteboard(server.address, viewerId, getBoardVersionScene, {
      boardId,
      revision,
    });
    expectNativeScene(archived.scene, revision, 16);

    const args = { boardId, objectIds: [retiredEmbedId, documentId] };
    const payloads = await callWhiteboard(server.address, viewerId, getObjectPayloads, args);
    const historical = await callWhiteboard(server.address, viewerId, getBoardVersionPayloads, {
      ...args,
      revision,
    });

    for (const { results } of [payloads, historical]) {
      expect(results).toMatchObject([
        { objectId: retiredEmbedId, result: { case: 'unavailable' } },
        {
          objectId: documentId,
          result: { case: 'payload', value: { body: { case: 'document' } } },
        },
      ]);
    }
    expect(readRetiredEmbedRows(server.databasePath)).toEqual(before);
  },
);

test('materializes imported connector text on first edit and rejects stale edits after undo', async () => {
  seedMetadataConnector(server.databasePath);
  await expectMetadataConnector(0n);

  const commandId = 'edit-imported-connector';
  const text = 'Updated imported connector';
  const edit = { case: 'text', value: { text } } as const;
  const saved = await editContent(metadataConnectorId, commandId, 0n, edit);
  expect(saved.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      boardRevision: 1n,
      changedObjects: [{ objectId: metadataConnectorId, label: text, payloadVersion: 1n }],
      changedPayloads: [connectorText(text, 1n)],
    },
  });
  await server.restart();
  expect((await readPayload(metadataConnectorId)).results).toMatchObject([connectorText(text, 1n)]);
  expect(await editContent(metadataConnectorId, commandId, 0n, edit)).toEqual(saved);

  const undone = await callWhiteboard(server.address, editorId, reverseBoardEdit, {
    boardId: mainBoardId,
    commandId: 'undo-imported-connector',
    source: { case: 'editCommandId', value: commandId },
  });
  expect(undone.receipt?.outcome).toMatchObject({ case: 'applied', value: { boardRevision: 2n } });
  await expectMetadataConnector(2n);

  const stale = await editContent(metadataConnectorId, 'stale-imported-connector', 0n, edit);
  expect(stale.receipt?.outcome).toMatchObject({
    case: 'conflict',
    value: { boardRevision: 2n, currentPayloads: [connectorText(metadataConnectorLabel, 2n)] },
  });
  await expectMetadataConnector(2n);
  const edited = await editContent(metadataConnectorId, 'retry-imported-connector', 2n, edit);
  expect(edited.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: { boardRevision: 3n, changedPayloads: [connectorText(text, 3n)] },
  });
});

function tableEdit(
  columnIds: string[],
  columnWidths: number[],
  widths?: [number, number],
  rowIds = ['row-1'],
): ContentEdit {
  const cells = columnIds.map((id) => ({ value: { case: 'text' as const, value: id } }));

  return {
    case: 'table',
    value: {
      table: {
        text: 'Schedule',
        grid: { rows: rowIds.map(() => ({ cells })), rowIds, columnIds, columnWidths, head: true },
      },
      widthChange: widths ? { expectedWidth: widths[0], width: widths[1] } : undefined,
    },
  };
}

test.each([false, true])('commits a row and its frame together with lock %s', async (locked) => {
  seedNativeObjects(server.databasePath, locked);
  const columns = [240, 240];
  const add = tableEdit(initialColumns, columns, undefined, ['row-1', 'row-2']);
  const saved = await editContent(tableId, 'table-add-row', 0n, add);
  expect(saved.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        {
          objectId: tableId,
          geometry: { x: 12, y: 28, height: locked ? 120 : 240, width: originalWidth },
          geometryVersion: locked ? 0n : 1n,
          payloadVersion: 1n,
        },
      ],
    },
  });

  await server.restart();
  expect((await editContent(tableId, 'table-add-row', 0n, add)).receipt).toEqual(saved.receipt);
  const removed = await editContent(
    tableId,
    'table-remove-row',
    1n,
    tableEdit(initialColumns, columns),
  );
  expect(removed.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        {
          objectId: tableId,
          geometry: { height: 120, width: originalWidth },
          geometryVersion: locked ? 0n : 2n,
          payloadVersion: 2n,
        },
      ],
    },
  });
});

test('keeps locked table content writable while allowing same-frame columns to be added', async () => {
  seedNativeObjects(server.databasePath, true);
  const cell = await editContent(tableId, 'table-cell', 0n, tableEdit(initialColumns, [240, 240]));
  expect(cell.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [{ objectId: tableId, geometryVersion: 0n, payloadVersion: 1n }],
    },
  });

  const add = tableEdit(extendedColumns, [160, 160, 160], [originalWidth, originalWidth]);
  const changed = await editContent(tableId, 'table-add', 1n, add);
  expect(changed.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        {
          objectId: tableId,
          geometry: { width: originalWidth },
          geometryVersion: 1n,
          payloadVersion: 2n,
        },
      ],
    },
  });

  const dragged = tableEdit(extendedColumns, [120, 200, 160], [originalWidth, originalWidth]);
  const drag = await editContent(tableId, 'table-column-drag', 2n, dragged);
  const frame = tableEdit(extendedColumns, [160, 160, 160], [originalWidth, 540]);
  const resize = await editContent(tableId, 'table-frame-resize', 2n, frame);
  for (const result of [drag, resize]) {
    expect(result.receipt?.outcome).toMatchObject({
      case: 'rejected',
      value: { reason: BoardEditRejectionReason.GEOMETRY_LOCKED },
    });
  }
});

test('compares table frame width and preserves both versions across a receipt replay and reopen', async () => {
  seedNativeObjects(server.databasePath, false);
  const stale = tableEdit(initialColumns, [300, 240], [460, 540]);
  const conflict = await editContent(tableId, 'table-stale-width', 0n, stale);
  expect(conflict.receipt?.outcome).toMatchObject({
    case: 'conflict',
    value: { currentObjects: [{ objectId: tableId, geometry: { width: originalWidth } }] },
  });

  const edit = tableEdit(initialColumns, [300, 240], [originalWidth, 540]);
  const saved = await editContent(tableId, 'table-width', 0n, edit);
  expect(saved.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        { objectId: tableId, label: 'Schedule', geometry: { width: 540 }, geometryVersion: 1n },
      ],
    },
  });

  await server.restart();
  const replayed = await editContent(tableId, 'table-width', 0n, edit);
  expect(replayed.receipt).toEqual(saved.receipt);

  const loaded = await readPayload(tableId);
  expect(loaded.results[0]?.result).toMatchObject({
    case: 'payload',
    value: {
      payloadVersion: 1n,
      body: {
        case: 'table',
        value: { grid: { columnIds: initialColumns, columnWidths: [300, 240] } },
      },
    },
  });
});

test('selects known sticker IDs and saves the matching board label', async () => {
  seedNativeObjects(server.databasePath, false);
  const edit = { case: 'sticker', value: { stickerId: 'rocket' } } as const;
  const saved = await editContent(stickerId, 'sticker-rocket', 0n, edit);
  expect(saved.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: { changedObjects: [{ objectId: stickerId, geometryVersion: 0n, label: '火箭' }] },
  });

  const unknown = await editContent(stickerId, 'sticker-unknown', 1n, {
    case: 'sticker',
    value: { stickerId: 'unknown' },
  });
  expect(unknown.receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.INVALID_EDIT },
  });

  const payload = await readPayload(stickerId);
  expect(payload.results[0]?.result).toMatchObject({
    case: 'payload',
    value: { body: { case: 'sticker', value: { stickerId: 'rocket' } } },
  });
});

test('saves legacy sticker text through the same receipt while preserving the geometry lock', async () => {
  seedNativeObjects(server.databasePath, false);
  const edit = { case: 'sticker', value: { fallback: '✦' } } as const;
  const saved = await editContent(legacyStickerId, 'sticker-symbol', 0n, edit);
  expect(saved.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        { objectId: legacyStickerId, geometryVersion: 0n, locked: true, label: '✦' },
      ],
    },
  });
  const payload = await readPayload(legacyStickerId);
  expect(payload.results[0]?.result).toMatchObject({
    case: 'payload',
    value: { body: { case: 'sticker', value: { fallback: '✦' } } },
  });
  const graphic = await editContent(stickerId, 'sticker-reject-text', 0n, edit);
  expect(graphic.receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.INVALID_EDIT },
  });
});

const crop = { zoom: 2, x: 0.2, y: 0.8 };
const naturalSize = { width: 1, height: 1 };
const cropEdit = { case: 'crop', value: { crop, naturalSize } } as const;

test('retains source and frame during crop, while checking finite values and ancestor locks', async () => {
  seedNativeObjects(server.databasePath, false);
  const invalid = await editContent(imageId, 'invalid-crop', 0n, {
    case: 'crop',
    value: { crop: { ...crop, x: 1.5 }, naturalSize },
  });
  expect(invalid.receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.INVALID_EDIT },
  });

  const locked = await editContent(lockedImageId, 'locked-crop', 0n, cropEdit);
  expect(locked.receipt?.outcome).toMatchObject({
    case: 'rejected',
    value: { reason: BoardEditRejectionReason.GEOMETRY_LOCKED },
  });
  const success = await editContent(imageId, 'confirmed-crop', 0n, cropEdit);
  expect(success.receipt?.outcome).toMatchObject({
    case: 'applied',
    value: {
      changedObjects: [
        { objectId: imageId, geometry: { width: originalWidth }, geometryVersion: 0n },
      ],
    },
  });

  await server.restart();
  const payload = await readPayload(imageId);
  expect(payload.results[0]?.result).toMatchObject({
    case: 'payload',
    value: {
      payloadVersion: 1n,
      body: { case: 'image', value: { src: assetPath, crop, naturalSize } },
    },
  });
});
