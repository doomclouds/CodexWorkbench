import type {
  BoardEditApplied,
  PayloadRecord,
  StoredBoardEditReceipt,
  StoredReceipt,
} from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { decodeBoardCustomColors } from './board-custom-colors.js';
import {
  readRetiredVersionIds,
  readVersionObjects,
  readVersionPayloads,
} from './board-history-storage.js';
import { decodeReceiptObject } from './board-object-storage.js';
import { detachRetiredObjects, isRetiredObject } from './retired-objects.js';
import {
  decodeJson,
  decodePayloadRow,
  storedArray,
  storedBool,
  storedDecimalVersion,
  storedRecord,
  storedText,
} from './stored-values.js';

interface PayloadReference {
  readonly objectId: string;
  readonly payloadVersion: bigint;
}

type ReceiptDetails = Pick<BoardEditApplied, 'payloads' | 'order' | 'detailsExpired'>;

function payloadReference(raw: unknown): PayloadReference {
  const value = storedRecord(raw, 'receipt payload reference');

  return {
    objectId: storedText(value.objectId, 'objectId'),
    payloadVersion: storedDecimalVersion(value.payloadVersion, 'payloadVersion'),
  };
}

function serializedReference({ objectId, payloadVersion }: PayloadReference) {
  return { objectId, payloadVersion: payloadVersion.toString() };
}

function hasVersion(connection: SqliteConnection, boardId: string, revision: bigint): boolean {
  const available = connection
    .prepare(`
    SELECT 1 FROM board_versions WHERE board_id = ?1 AND revision = ?2
    UNION ALL
    SELECT 1 FROM boards WHERE board_id = ?1 AND revision = ?2
    LIMIT 1
  `)
    .get(boardId, revision);

  return available !== undefined;
}

function readMatchingCurrentPayloads(
  connection: SqliteConnection,
  boardId: string,
  references: readonly PayloadReference[],
): readonly PayloadRecord[] {
  if (!references.length) {
    return [];
  }

  const query = connection.prepare(`
    SELECT p.object_id, p.payload_version, p.body_kind, p.body_json
    FROM json_each(?) AS expected
    CROSS JOIN object_payloads AS p
      ON p.board_id = ? AND p.object_id = json_extract(expected.value, '$.objectId')
        AND p.payload_version = CAST(json_extract(expected.value, '$.payloadVersion') AS INTEGER)
    WHERE p.body_kind <> 'embed'
  `);
  query.setReadBigInts(true);

  return query
    .all(JSON.stringify(references.map(serializedReference)), boardId)
    .map(decodePayloadRow);
}

function readReceiptDetails(
  connection: SqliteConnection,
  boardId: string,
  revision: bigint,
  snapshot: Record<string, unknown>,
): ReceiptDetails {
  const references = storedArray(snapshot.payloads, 'payloads').map(payloadReference);
  const hasOrder =
    snapshot.hasOrder === undefined
      ? snapshot.order !== undefined
      : storedBool(snapshot.hasOrder, 'hasOrder');

  if (!references.length && !hasOrder) {
    return { payloads: [] };
  }

  const available = hasVersion(connection, boardId, revision);
  const found = available
    ? readVersionPayloads(
        connection,
        boardId,
        revision,
        references.map(({ objectId }) => objectId),
      )
    : readMatchingCurrentPayloads(connection, boardId, references);
  const byId = new Map(found.map((payload) => [payload.objectId, payload]));
  const payloads = references.flatMap(({ objectId, payloadVersion }) => {
    const payload = byId.get(objectId);

    return payload?.payloadVersion === payloadVersion ? [payload] : [];
  });
  const order =
    hasOrder && available
      ? readVersionObjects(connection, boardId, revision).map(({ objectId }) => objectId)
      : undefined;
  const missingDetails = payloads.length !== references.length || (hasOrder && order === undefined);

  return { payloads, order, detailsExpired: missingDetails || undefined };
}

function storedIds(raw: unknown, field: string): readonly string[] {
  return storedArray(raw, field).map((id) => storedText(id, field));
}

function optionalCustomColors(raw: unknown) {
  return raw === undefined ? undefined : decodeBoardCustomColors(raw);
}

function readStoredReceipt(
  connection: SqliteConnection,
  boardId: string,
  actorId: string,
  commandId: string,
  table: 'command_receipts' | 'board_edit_receipts',
) {
  const row = connection
    .prepare(`
    SELECT signature, receipt_json FROM ${table}
    WHERE board_id = ? AND actor_id = ? AND command_id = ?
  `)
    .get(boardId, actorId, commandId);

  if (!row) {
    return undefined;
  }

  const value = storedRecord(decodeJson(row.receipt_json, 'receipt_json'), 'receipt_json');
  const boardRevision = storedDecimalVersion(value.boardRevision, 'boardRevision');
  const restoredObjects = storedArray(value.objects, 'objects')
    .map(decodeReceiptObject)
    .filter((object) => !isRetiredObject(object));

  const signature = storedText(row.signature, 'signature');
  const objects = detachRetiredObjects(restoredObjects, () =>
    readRetiredVersionIds(connection, boardId, boardRevision),
  );

  return { signature, value, outcome: { kind: 'applied' as const, boardRevision, objects } };
}

export function readReceipt(
  connection: SqliteConnection,
  boardId: string,
  actorId: string,
  commandId: string,
): StoredReceipt | undefined {
  const stored = readStoredReceipt(connection, boardId, actorId, commandId, 'command_receipts');

  return (
    stored && {
      signature: stored.signature,
      receipt: { boardId, commandId, outcome: stored.outcome },
    }
  );
}

export function readEditReceipt(
  connection: SqliteConnection,
  boardId: string,
  actorId: string,
  commandId: string,
): StoredBoardEditReceipt | undefined {
  const stored = readStoredReceipt(connection, boardId, actorId, commandId, 'board_edit_receipts');
  if (!stored) {
    return undefined;
  }

  const { signature, value, outcome } = stored;

  return {
    signature,
    advancedRevision: value.advancedRevision === true || undefined,
    receipt: {
      boardId,
      commandId,
      outcome: {
        ...outcome,
        ...readReceiptDetails(connection, boardId, outcome.boardRevision, value),
        customColors: optionalCustomColors(value.customColors),
        previousCustomColors: optionalCustomColors(value.previousCustomColors),
        removedObjectIds: storedIds(value.removedObjectIds, 'removedObjectIds'),
        layerChangedObjectIds:
          value.layerChangedObjectIds === undefined
            ? undefined
            : storedIds(value.layerChangedObjectIds, 'layerChangedObjectIds'),
        removedPayloadObjectIds: storedIds(
          value.removedPayloadObjectIds,
          'removedPayloadObjectIds',
        ),
      },
    },
  };
}

function receiptSnapshot(outcome: Pick<BoardEditApplied, 'boardRevision' | 'objects'>) {
  return {
    boardRevision: outcome.boardRevision.toString(),
    objects: outcome.objects.map((object) => ({
      ...object,
      geometryVersion: object.geometryVersion.toString(),
      payloadVersion: object.payloadVersion?.toString(),
    })),
  };
}

export function saveReceipt(
  connection: SqliteConnection,
  actorId: string,
  stored: StoredReceipt,
): void {
  const { boardId, commandId, outcome } = stored.receipt;
  if (outcome.kind !== 'applied') {
    throw new Error('Only applied commands have a durable receipt.');
  }

  const receiptJson = JSON.stringify(receiptSnapshot(outcome));

  connection
    .prepare(`
    INSERT INTO command_receipts (board_id, actor_id, command_id, signature, receipt_json)
    VALUES (?, ?, ?, ?, ?)
  `)
    .run(boardId, actorId, commandId, stored.signature, receiptJson);
}

export function saveEditReceipt(
  connection: SqliteConnection,
  actorId: string,
  { signature, receipt, advancedRevision }: StoredBoardEditReceipt,
) {
  const { boardId, commandId, outcome } = receipt;
  if (outcome.kind !== 'applied') {
    throw new Error('Only applied board changes have a durable receipt.');
  }

  const snapshot = JSON.stringify({
    advancedRevision,
    ...receiptSnapshot(outcome),
    payloads: outcome.payloads.map(serializedReference),
    removedObjectIds: outcome.removedObjectIds,
    removedPayloadObjectIds: outcome.removedPayloadObjectIds ?? [],
    hasOrder: outcome.order !== undefined,
    layerChangedObjectIds: outcome.layerChangedObjectIds,
    customColors: outcome.customColors,
    previousCustomColors: outcome.previousCustomColors,
  });

  connection
    .prepare(`
    INSERT INTO board_edit_receipts (board_id, actor_id, command_id, signature, receipt_json)
    VALUES (?, ?, ?, ?, ?)
  `)
    .run(boardId, actorId, commandId, signature, snapshot);
}
