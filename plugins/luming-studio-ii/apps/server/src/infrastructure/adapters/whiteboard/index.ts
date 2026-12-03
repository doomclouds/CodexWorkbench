import type {
  BoardEditReader,
  BoardEditRepository,
  BoardEditWriter,
  BoardHeader,
  BoardObject,
  BoardEditPlanningReader,
  BoardSuggestionRepository,
  ExportAssetRead,
  PayloadRecord,
  StoredReceipt,
} from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection, SqliteDatabase } from '../../platform/index.js';
import { isTrashedBoardOwner, readBoardAccess } from '../authorization/index.js';
import { readBackupDetails, readBackupMetadata } from './board-backup-metadata.js';
import { readBoardCustomColors } from './board-custom-colors.js';
import {
  advanceBoardRevision,
  applyBoardChanges,
  boardEditSchema,
  hasUsedObjectId,
} from './board-edit-storage.js';
import { readEditReceipt, saveEditReceipt } from './board-edit-receipts.js';
import {
  initializeBoardHistory,
  publishBoardVersion,
  readBoardVersion,
  readBoardVersions,
  readRetiredVersionIds,
  readVersionObjects,
  readVersionPayloadByteSize,
  readVersionPayloads,
  recordObjectHistory,
} from './board-history-storage.js';
import { decodeReceiptObject, decodeSceneObject } from './board-object-storage.js';
import { parseStoredObjectPayload } from '../payload-codec/index.js';
import {
  decodeJson,
  decodePayload,
  storedArray,
  storedDecimalVersion,
  storedRecord,
  storedText,
  storedVersion,
} from './stored-values.js';
import {
  detachRetiredObjects,
  isRetiredObject,
  readRetiredIds,
  retiredKinds,
} from './retired-objects.js';
import { whiteboardSchema } from './whiteboard-schema.js';
import {
  boardSuggestionsSchema,
  createSuggestionMutations,
  createSuggestionQueries,
} from './board-suggestions.js';

export {
  recordAgentBoardCreationVersion,
  recordBoardLifecycleVersion,
} from './board-history-storage.js';

const sceneFields = `
  SELECT o.object_id, o.kind, o.label, o.x, o.y, o.width, o.height, o.rotation,
         o.geometry_version, p.payload_version, o.locked, o.parent_id, o.group_id,
         o.appearance_json, o.detail_json
`;
const payloadVersionJoin = `
  LEFT JOIN object_payloads AS p INDEXED BY object_payloads_versions
    ON p.board_id = o.board_id AND p.object_id = o.object_id
`;
const sceneOrder = 'ORDER BY o.layer_index, o.object_id';
const scopedScene = `
  ${sceneFields}
  FROM board_objects AS o
  ${payloadVersionJoin}
  WHERE o.board_id = ? AND o.kind NOT IN ${retiredKinds}
`;
const listScene = `${scopedScene} ${sceneOrder}`;
const listGroup = `${scopedScene} AND o.group_id = ? ${sceneOrder}`;
const listChildren = `${scopedScene} AND o.parent_id = ? ${sceneOrder}`;
const listTargets = `
  ${sceneFields}
  FROM (SELECT DISTINCT value AS object_id FROM json_each(?)) AS target
  CROSS JOIN board_objects AS o ON o.board_id = ? AND o.object_id = target.object_id
  ${payloadVersionJoin}
  WHERE o.kind NOT IN ${retiredKinds}
  ${sceneOrder}
`;

interface ImportedPayload {
  readonly version: bigint;
  readonly kind: string;
  readonly json: string;
}

interface ImportedObject {
  readonly objectId: string;
  readonly kind: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly geometryVersion: bigint;
  readonly locked: boolean;
  readonly parentId?: string;
  readonly groupId?: string;
  readonly appearanceJson?: string;
  readonly detailJson?: string;
  readonly payload?: ImportedPayload;
}

export function validateImportedObject(
  object: ImportedObject,
  isStaticSvg?: (source: string) => boolean,
): void {
  const { payload } = object;
  decodeSceneObject({
    object_id: object.objectId,
    kind: object.kind,
    label: object.label,
    x: object.x,
    y: object.y,
    width: object.width,
    height: object.height,
    rotation: object.rotation,
    geometry_version: object.geometryVersion,
    payload_version: payload?.version ?? null,
    locked: object.locked ? 1n : 0n,
    parent_id: object.parentId ?? null,
    group_id: object.groupId ?? null,
    appearance_json: object.appearanceJson ?? null,
    detail_json: object.detailJson ?? null,
  });

  if (payload) {
    const data = decodePayload(payload.json);
    if (
      payload.kind === 'svg' &&
      (typeof data.source !== 'string' || !isStaticSvg?.(data.source))
    ) {
      throw new Error('Invalid archived SVG source');
    }

    parseStoredObjectPayload({
      bodyKind: payload.kind,
      payloadVersion: payload.version,
      data,
    });
  }
}

function readObjects(
  connection: SqliteConnection,
  boardId: string,
  statement: string,
  ...params: (string | number)[]
): BoardObject[] {
  const query = connection.prepare(statement);
  query.setReadBigInts(true);

  return detachRetiredObjects(query.all(...params).map(decodeSceneObject), () =>
    readRetiredIds(connection, boardId),
  );
}

function readBoard(connection: SqliteConnection, boardId: string): BoardHeader | undefined {
  const query = connection.prepare('SELECT title, revision FROM boards WHERE board_id = ?');
  query.setReadBigInts(true);
  const row = query.get(boardId);
  if (!row) {
    return undefined;
  }

  return {
    boardId,
    title: storedText(row.title, 'title'),
    revision: storedVersion(row.revision, 'revision'),
  };
}

function readPayloads(
  connection: SqliteConnection,
  boardId: string,
  objectIds: readonly string[],
): PayloadRecord[] {
  if (objectIds.length === 0) {
    return [];
  }

  const query = connection.prepare(`
    SELECT object_id, payload_version, body_kind, body_json
    FROM object_payloads
    WHERE board_id = ? AND body_kind <> 'embed' AND object_id IN (SELECT value FROM json_each(?))
  `);
  query.setReadBigInts(true);

  return query.all(boardId, JSON.stringify(objectIds)).map((row) => ({
    objectId: storedText(row.object_id, 'object_id'),
    payloadVersion: storedVersion(row.payload_version, 'payload_version'),
    bodyKind: storedText(row.body_kind, 'body_kind'),
    data: decodePayload(row.body_json),
  }));
}

function readPayloadByteSize(
  connection: SqliteConnection,
  boardId: string,
  objectIds: readonly string[],
  revision?: bigint,
): bigint {
  if (revision !== undefined) {
    return readVersionPayloadByteSize(connection, boardId, revision, objectIds);
  }
  if (objectIds.length === 0) {
    return 0n;
  }

  const query = connection.prepare(`
    SELECT coalesce(sum(octet_length(body_json)), 0) AS total_bytes
    FROM object_payloads
    WHERE board_id = ? AND body_kind <> 'embed' AND object_id IN (SELECT value FROM json_each(?))
  `);
  query.setReadBigInts(true);

  return storedVersion(query.get(boardId, JSON.stringify(objectIds))?.total_bytes, 'total_bytes');
}

function readBackupAsset(
  connection: SqliteConnection,
  boardId: string,
  assetId: string,
  maximumBytes: number,
) {
  const row = connection
    .prepare(`
      SELECT mime_type, CASE WHEN length(bytes) <= ? THEN bytes END AS bytes
      FROM board_archive_assets
      WHERE board_id = ? AND asset_id = ?
    `)
    .get(maximumBytes, boardId, assetId);

  if (!row) {
    return undefined;
  }
  if (row.bytes === null) {
    return { kind: 'tooLarge' } as const;
  }
  if (!(row.bytes instanceof Uint8Array)) {
    throw new Error('Invalid archived asset bytes.');
  }

  return {
    kind: 'asset',
    asset: {
      mimeType: storedText(row.mime_type, 'asset mime type'),
      bytes: row.bytes,
    },
  } as const;
}

function readExportAsset(
  connection: SqliteConnection,
  boardId: string,
  assetId: string,
  maximumBytes: number,
): ExportAssetRead | undefined {
  const result = readBackupAsset(connection, boardId, assetId, maximumBytes);
  if (result?.kind !== 'asset') {
    return result;
  }

  const { mimeType, bytes } = result.asset;
  return {
    kind: 'asset',
    asset: {
      mimeType,
      byteLength: bytes.byteLength,
      base64: Buffer.from(bytes).toString('base64'),
    },
  };
}

function readReceipt(
  connection: SqliteConnection,
  boardId: string,
  actorId: string,
  commandId: string,
): StoredReceipt | undefined {
  const row = connection
    .prepare(`
    SELECT signature, receipt_json
    FROM command_receipts
    WHERE board_id = ? AND actor_id = ? AND command_id = ?
  `)
    .get(boardId, actorId, commandId);

  if (!row) {
    return undefined;
  }

  const data = storedRecord(decodeJson(row.receipt_json, 'receipt_json'), 'receipt_json');
  const boardRevision = storedDecimalVersion(data.boardRevision, 'boardRevision');
  const objects = storedArray(data.objects, 'objects')
    .map(decodeReceiptObject)
    .filter((object) => !isRetiredObject(object));

  return {
    signature: storedText(row.signature, 'signature'),
    receipt: {
      boardId,
      commandId,
      outcome: {
        kind: 'applied',
        boardRevision,
        objects: detachRetiredObjects(objects, () =>
          readRetiredVersionIds(connection, boardId, boardRevision),
        ),
      },
    },
  };
}

function saveGeometry(
  connection: SqliteConnection,
  boardId: string,
  objects: readonly BoardObject[],
): void {
  recordObjectHistory(
    connection,
    boardId,
    objects.map(({ objectId }) => objectId),
  );
  const update = connection.prepare(`
    UPDATE board_objects
    SET x = ?, y = ?, detail_json = ?, geometry_version = ?
    WHERE board_id = ? AND object_id = ? AND geometry_version = ?
  `);
  update.setReadBigInts(true);

  for (const object of objects) {
    const { objectId, geometry, geometryVersion, detail } = object;
    const detailJson = detail === undefined ? null : JSON.stringify(detail);
    const result = update.run(
      geometry.x,
      geometry.y,
      detailJson,
      geometryVersion,
      boardId,
      objectId,
      geometryVersion - 1n,
    );

    if (result.changes !== 1n) {
      throw new Error('The object geometry changed before the transaction updated it.');
    }
  }
}

function saveReceipt(connection: SqliteConnection, actorId: string, stored: StoredReceipt): void {
  const { boardId, commandId, outcome } = stored.receipt;
  if (outcome.kind !== 'applied') {
    throw new Error('Only applied commands have a durable receipt.');
  }

  const receiptJson = JSON.stringify({
    boardRevision: outcome.boardRevision.toString(),
    objects: outcome.objects.map((object) => ({
      ...object,
      geometryVersion: object.geometryVersion.toString(),
      payloadVersion: object.payloadVersion?.toString(),
    })),
  });

  connection
    .prepare(`
    INSERT INTO command_receipts (board_id, actor_id, command_id, signature, receipt_json)
    VALUES (?, ?, ?, ?, ?)
  `)
    .run(boardId, actorId, commandId, stored.signature, receiptJson);
}

function createReader(connection: SqliteConnection, ownerDisplayName?: string): BoardEditReader {
  return {
    getAccess: (boardId, actorId) => {
      const access = readBoardAccess(connection, boardId, actorId);

      return access && { canEdit: access.canEdit, isOwner: access.isOwner };
    },
    isTrashedOwner: (boardId, actorId) => isTrashedBoardOwner(connection, boardId, actorId),
    getBoard: (boardId) => readBoard(connection, boardId),
    getBoardCustomColors: (boardId) => readBoardCustomColors(connection, boardId),
    getBackupMetadata: (boardId, actorId) => readBackupMetadata(connection, boardId, actorId),
    getBackupDetails: (boardId) => readBackupDetails(connection, boardId),
    getBackupAsset: (boardId, assetId, maximumBytes) =>
      readBackupAsset(connection, boardId, assetId, maximumBytes),
    listObjects: (boardId, limit) =>
      limit === undefined
        ? readObjects(connection, boardId, listScene, boardId)
        : readObjects(connection, boardId, listScene + ' LIMIT ?', boardId, limit),
    getObjects: (boardId, objectIds) =>
      objectIds.length === 0
        ? []
        : readObjects(connection, boardId, listTargets, JSON.stringify(objectIds), boardId),
    getPayloads: (boardId, objectIds) => readPayloads(connection, boardId, objectIds),
    payloadByteSize: (boardId, ids, revision) =>
      readPayloadByteSize(connection, boardId, ids, revision),
    getExportAsset: (boardId, assetId, maximumBytes) =>
      readExportAsset(connection, boardId, assetId, maximumBytes),
    getReceipt: (boardId, actorId, commandId) =>
      readReceipt(connection, boardId, actorId, commandId),
    getEditReceipt: (boardId, actorId, commandId) =>
      readEditReceipt(connection, boardId, actorId, commandId),
    listVersions: (boardId, before, limit) =>
      readBoardVersions(connection, boardId, before, limit, ownerDisplayName),
    getVersion: (boardId, revision) =>
      readBoardVersion(connection, boardId, revision, ownerDisplayName),
    listVersionObjects: (boardId, revision, objectIds) =>
      readVersionObjects(connection, boardId, revision, objectIds),
    hasRetiredObjectsAt: (boardId, revision, ids) =>
      ids.length > 0 && readRetiredVersionIds(connection, boardId, revision, ids).size > 0,
    getVersionPayloads: (boardId, revision, objectIds) =>
      readVersionPayloads(connection, boardId, revision, objectIds),
  };
}

function readRelatedConnectors(
  connection: SqliteConnection,
  boardId: string,
  ids: readonly string[],
) {
  if (!ids.length) {
    return [];
  }

  const query = `
    WITH attached AS (
      SELECT connector.object_id
      FROM json_each(?) AS target
      CROSS JOIN board_objects AS connector INDEXED BY board_connector_start
        ON connector.board_id = ? AND connector.kind = 'connector'
        AND json_extract(connector.detail_json, '$.start.attachment.objectId') = target.value
      UNION
      SELECT connector.object_id
      FROM json_each(?) AS target
      CROSS JOIN board_objects AS connector INDEXED BY board_connector_end
        ON connector.board_id = ? AND connector.kind = 'connector'
        AND json_extract(connector.detail_json, '$.end.attachment.objectId') = target.value
    )
    ${sceneFields}
    FROM attached
    CROSS JOIN board_objects AS o ON o.board_id = ? AND o.object_id = attached.object_id
    ${payloadVersionJoin}
    ${sceneOrder}
  `;
  const targets = JSON.stringify(ids);

  return readObjects(connection, boardId, query, targets, boardId, targets, boardId, boardId);
}

function createPlanningReader(
  connection: SqliteConnection,
): BoardEditReader & BoardEditPlanningReader {
  const reader = createReader(connection);

  return {
    ...reader,
    listGroupObjects: (boardId, groupId) =>
      readObjects(connection, boardId, listGroup, boardId, groupId),
    listChildObjects: (boardId, parentId) =>
      readObjects(connection, boardId, listChildren, boardId, parentId),
    hasUsedObjectId: (boardId, objectId) => hasUsedObjectId(connection, boardId, objectId),
    listRelatedConnectors: (boardId, ids) => readRelatedConnectors(connection, boardId, ids),
  };
}

function createWriter(
  connection: SqliteConnection,
  markChange: (boardId?: string, payloads?: readonly PayloadRecord[]) => void,
): BoardEditWriter {
  const reader = createPlanningReader(connection);

  return {
    ...reader,
    saveGeometry: (boardId, objects) => saveGeometry(connection, boardId, objects),
    advanceBoardRevision(boardId, commit) {
      const before = commit ? readBoard(connection, boardId) : undefined;
      const revision = advanceBoardRevision(connection, boardId);
      if (before && commit) {
        publishBoardVersion(connection, before, revision, commit);
      }
      markChange();

      return revision;
    },
    saveReceipt: (actorId, stored) => saveReceipt(connection, actorId, stored),
    applyBoardChanges(board, changes, commit) {
      const outcome = applyBoardChanges(connection, board, changes, commit, (ids) =>
        reader.getObjects(board.boardId, ids),
      );

      if (outcome.boardRevision > board.revision) {
        markChange(board.boardId, outcome.payloads);
      }

      return outcome;
    },
    saveEditReceipt: (actorId, stored) => saveEditReceipt(connection, actorId, stored),
  };
}

type SvgCommitted = (boardId: string, objectId: string, payloadVersion: bigint) => void;

function writeBoardChanges<T>(
  database: SqliteDatabase,
  onChanged: (() => void) | undefined,
  work: (writer: BoardEditWriter, connection: SqliteConnection) => T,
  onSvgCommitted?: SvgCommitted,
): T {
  let changed = false;
  const svgChanges: Parameters<SvgCommitted>[] = [];
  const result = database.write((connection) =>
    work(
      createWriter(connection, (boardId, payloads) => {
        changed = true;
        if (onSvgCommitted && boardId && payloads) {
          for (const { bodyKind, objectId, payloadVersion } of payloads) {
            if (bodyKind === 'svg') {
              svgChanges.push([boardId, objectId, payloadVersion]);
            }
          }
        }
      }),
      connection,
    ),
  );

  if (changed) {
    onChanged?.();
  }
  for (const target of svgChanges) {
    onSvgCommitted?.(...target);
  }

  return result;
}

export function createWhiteboardRepository(
  database: SqliteDatabase,
  onChanged?: () => void,
  ownerDisplayName?: string,
  onSvgCommitted?: SvgCommitted,
): BoardEditRepository {
  database.write((connection) => {
    connection.exec(whiteboardSchema);
    connection.exec(boardEditSchema);
    initializeBoardHistory(connection);
  });

  return {
    read: (work) => database.read((connection) => work(createReader(connection, ownerDisplayName))),
    write: (work) => writeBoardChanges(database, onChanged, work, onSvgCommitted),
  };
}

export function createBoardSuggestionRepository(
  database: SqliteDatabase,
  onChanged?: () => void,
  onSvgCommitted?: SvgCommitted,
): BoardSuggestionRepository {
  database.write((connection) => connection.exec(boardSuggestionsSchema));

  return {
    read: (work) =>
      database.read((connection) =>
        work({ ...createPlanningReader(connection), ...createSuggestionQueries(connection) }),
      ),
    write: (work) =>
      writeBoardChanges(
        database,
        onChanged,
        (writer, connection) =>
          work({
            ...writer,
            ...createSuggestionQueries(connection),
            ...createSuggestionMutations(connection),
          }),
        onSvgCommitted,
      ),
  };
}
