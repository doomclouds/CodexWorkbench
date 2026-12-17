import type {
  ArchiveImportCommand,
  AssetByteRange,
  AssetRead,
  PublishedAsset,
} from '../../../modules/archives/ports/index.js';
import {
  readStagedArchiveChunks,
  readStagedArchiveEntry,
  type StagedCurrentArchive,
} from '../../platform/archives/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { isTrashedBoardOwner, readBoardAccess } from '../authorization/index.js';
import { registerBoard } from '../board-registration/index.js';
import {
  objectColumns,
  objectSlots,
  objectValues,
  writeArchiveHistory,
  type ArchiveHistoryObject,
  type ArchiveHistorySnapshot,
} from './history.js';
import { prepareArchiveScene, type ValidateNativeObject } from './restore-scene.js';
import { prepareRestoredMetadata, writeRestoredMetadata } from './restored-metadata.js';
import { ArchiveObjectError } from './scene.js';

export type ArchivePublication = ReturnType<typeof preparePublication>;

const webMediaTypes = new Set([
  'image/avif',
  'image/bmp',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
  'video/mp4',
  'video/ogg',
  'video/quicktime',
  'video/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
]);

function legacyVersionAuthors(history: readonly ArchiveHistorySnapshot[]) {
  const names = new Map<string, string>();
  for (const { actorId, agentName } of history) {
    if (actorId && agentName) {
      names.set(actorId, agentName);
    }
  }
  if (names.size) {
    return {
      actors: Array.from(names, ([id, name]) => ({ id, name, kind: 'agent', role: 'editor' })),
    };
  }
}

export function preparePublication(
  archive: StagedCurrentArchive,
  { actorId, boardId }: ArchiveImportCommand,
  validate: ValidateNativeObject,
) {
  const prefix = `/assets/${archive.sourceBoardId}/`;
  const assetIds = new Set<string>();
  function resolveSource(source: string, kind: 'reference' | 'text'): string {
    if (!source.startsWith('/assets/')) {
      return source;
    }

    const assetId = source.slice(prefix.length);
    if (!source.startsWith(prefix) || !archive.assets.has(assetId)) {
      if (kind === 'text') {
        return source;
      }

      throw new ArchiveObjectError('The board refers to an asset absent from its archive.');
    }

    assetIds.add(assetId);
    return `/studio-archive-assets/${boardId}/${assetId}`;
  }

  const origin = { sourceBoardId: archive.sourceBoardId, boardId };
  const scene = prepareArchiveScene(
    archive.objects,
    resolveSource,
    origin,
    validate,
    archive.restoration,
  );
  const details = archive.restoration?.details ?? legacyVersionAuthors(scene.history);
  const metadata = details
    ? prepareRestoredMetadata(details, actorId, (source, kind) =>
        resolveSource(source, source.startsWith(prefix) ? kind : 'text'),
      )
    : undefined;

  return { ...scene, assetIds, metadata };
}

function writeScene(
  connection: SqliteConnection,
  boardId: string,
  objects: readonly ArchiveHistoryObject[],
): void {
  const insertObject = connection.prepare(`
    INSERT INTO board_objects (
      board_id, object_id, ${objectColumns}
    ) VALUES (?, ?, ${objectSlots})
  `);
  const insertPayload = connection.prepare(`
    INSERT INTO object_payloads (board_id, object_id, payload_version, body_kind, body_json)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const object of objects) {
    insertObject.run(boardId, object.objectId, ...objectValues(object));

    if (object.payload) {
      insertPayload.run(
        boardId,
        object.objectId,
        object.payload.version,
        object.payload.kind,
        object.payload.json,
      );
    }
  }
}

export function publicMimeType(value: string): string {
  const lower = value.trim().toLowerCase();
  return webMediaTypes.has(lower) ? lower : 'application/octet-stream';
}

export function writePublication(
  connection: SqliteConnection,
  command: ArchiveImportCommand,
  archive: StagedCurrentArchive,
  publication: ArchivePublication,
): void {
  const { title } = archive;
  const { revision, pinned, createdAtMillis, updatedAtMillis, assetIds } = publication;
  const { actorId, boardId } = command;
  registerBoard(connection, {
    boardId,
    ownerId: actorId,
    title,
    revision,
    updatedAtMillis: updatedAtMillis ?? command.updatedAtMillis,
    pinned,
    entryVersion: 0n,
  });

  if (createdAtMillis !== undefined) {
    connection
      .prepare('INSERT INTO board_archive_metadata (board_id, created_at_millis) VALUES (?, ?)')
      .run(boardId, createdAtMillis);
  }
  if (archive.customColors?.length) {
    connection
      .prepare('INSERT INTO board_custom_colors (board_id, colors_json) VALUES (?, ?)')
      .run(boardId, JSON.stringify(archive.customColors));
  }

  writeScene(connection, boardId, publication.objects);
  const insertAsset = connection.prepare(`
    INSERT INTO board_archive_assets (board_id, asset_id, mime_type, bytes) VALUES (?, ?, ?, ?)
  `);

  for (const [assetId, entry] of archive.assets) {
    if (assetIds.has(assetId)) {
      insertAsset.run(
        boardId,
        assetId,
        publicMimeType(entry.mimeType),
        readStagedArchiveEntry(entry),
      );
    }
  }
  if (publication.history.length) {
    writeArchiveHistory(connection, boardId, publication.history);
  }
  if (publication.metadata) {
    writeRestoredMetadata(connection, boardId, publication.metadata);
  }
  const insertChunk = connection.prepare(`
    INSERT INTO board_archive_source_chunks (board_id, chunk_index, bytes) VALUES (?, ?, ?)
  `);
  let chunkIndex = 0;
  for (const bytes of readStagedArchiveChunks(archive)) {
    insertChunk.run(boardId, chunkIndex, bytes);
    chunkIndex += 1;
  }
}

const rangedMedia = [...webMediaTypes].filter((type) => type !== 'image/svg+xml');
const initialWindowBytes = 384 * 1024;
const maximumWindowBytes = 4 * initialWindowBytes;
const readAssetRange = `
  SELECT mime_type, length(bytes) AS total_bytes,
    CASE WHEN mime_type IN (${rangedMedia.map(() => '?').join(',')}) AND length(bytes) > ?
      THEN substr(bytes, ?, ?) ELSE bytes END AS bytes
  FROM board_archive_assets WHERE board_id = ? AND asset_id = ?
`;

interface AssetWindow {
  readonly key: string;
  readonly start: number;
  readonly totalBytes: number;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

const lastWindow = new WeakMap<SqliteConnection, AssetWindow>();

function assetWindowBytes({ start, expectedRevision }: AssetByteRange) {
  const continuing =
    expectedRevision !== undefined && start > 0 && start % initialWindowBytes === 0;

  return continuing ? maximumWindowBytes : initialWindowBytes;
}

function assetSnapshot(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  assetId: string,
  allowTrashedOwner: boolean,
) {
  const query = connection.prepare(`
    SELECT revision, total_changes() || ':' || data_version AS stamp
    FROM boards, pragma_data_version WHERE board_id = ?
  `);
  query.setReadBigInts(true);
  const row = query.get(boardId);

  if (typeof row?.stamp !== 'string' || typeof row.revision !== 'bigint') {
    throw new Error('Missing asset snapshot identity.');
  }

  const key = JSON.stringify([actorId, boardId, assetId, allowTrashedOwner, row.stamp]);

  return { key, revision: row.revision };
}

function readWindow(
  connection: SqliteConnection,
  window: AssetWindow,
  range: AssetByteRange,
): PublishedAsset | undefined {
  const offset = range.start - window.start;
  const length = Math.min(range.length, window.totalBytes - range.start);
  if (offset < 0 || length <= 0 || offset + length > window.bytes.byteLength) {
    return;
  }

  if (
    offset + length < window.bytes.byteLength &&
    window.bytes.buffer.byteLength <= maximumWindowBytes
  ) {
    lastWindow.set(connection, window);
  } else {
    lastWindow.delete(connection);
  }

  return {
    mimeType: window.mimeType,
    bytes: new Uint8Array(window.bytes.subarray(offset, offset + length)),
    ...(length < window.totalBytes ? { totalBytes: window.totalBytes } : {}),
  };
}

export function readPublishedAsset(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  assetId: string,
  allowTrashedOwner: boolean,
  range?: AssetByteRange,
): AssetRead {
  const access = readBoardAccess(connection, boardId, actorId);
  if (!access && !(allowTrashedOwner && isTrashedBoardOwner(connection, boardId, actorId))) {
    lastWindow.delete(connection);
    return range?.expectedRevision === undefined ? undefined : 'forbidden';
  }

  const snapshot = range && assetSnapshot(connection, actorId, boardId, assetId, allowTrashedOwner);
  if (range?.expectedRevision !== undefined && range.expectedRevision !== snapshot?.revision) {
    lastWindow.delete(connection);
    return 'stale';
  }

  return readStoredAsset(connection, boardId, assetId, range, snapshot?.key);
}

function readStoredAsset(
  connection: SqliteConnection,
  boardId: string,
  assetId: string,
  range: AssetByteRange | undefined,
  key: string | undefined,
): PublishedAsset | undefined {
  const previous = lastWindow.get(connection);
  if (range && previous && previous.key === key) {
    const cached = readWindow(connection, previous, range);
    if (cached) {
      return cached;
    }
  }
  lastWindow.delete(connection);

  const row = range
    ? connection
        .prepare(readAssetRange)
        .get(
          ...rangedMedia,
          range.start,
          range.start + 1,
          assetWindowBytes(range),
          boardId,
          assetId,
        )
    : connection
        .prepare(
          'SELECT mime_type, bytes FROM board_archive_assets WHERE board_id = ? AND asset_id = ?',
        )
        .get(boardId, assetId);

  if (!row) {
    return undefined;
  }

  const { mime_type: mimeType, bytes } = row;
  if (typeof mimeType !== 'string' || !(bytes instanceof Uint8Array)) {
    throw new Error('Invalid published asset data.');
  }

  if (range && key && rangedMedia.includes(mimeType)) {
    const totalBytes = row.total_bytes;
    if (typeof totalBytes !== 'number') {
      throw new Error('Invalid published asset size.');
    }

    const partial = range.start > 0 || totalBytes > range.length;
    if (partial && range.start < totalBytes) {
      return readWindow(
        connection,
        { key, start: range.start, totalBytes, bytes, mimeType },
        range,
      );
    }
  }

  return { mimeType: publicMimeType(mimeType), bytes };
}
