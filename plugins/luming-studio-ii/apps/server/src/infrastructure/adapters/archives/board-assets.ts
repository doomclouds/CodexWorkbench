import {
  hasAssetTextReference,
  hasPayloadAssetReference,
} from '@codexworkbench/luming-studio-ii-whiteboard-shared/asset-references';
import type {
  BoardAssetImport,
  BoardAssetPage,
  BoardAssetReference,
  BoardAssetRemoval,
  ImportedArchiveAsset,
} from '../../../modules/archives/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readBoardAccess } from '../authorization/index.js';
import { publicMimeType } from './publication.js';

export type SuggestionAssetReferenceCheck = (
  edit: { readonly kind: 'content' | 'geometry'; readonly bytes: Uint8Array },
  source: string,
) => boolean;

function assetSource(boardId: string, assetId: string): string {
  return '/studio-archive-assets/' + boardId + '/' + assetId;
}

function reference(boardId: string, row: SqliteRow): BoardAssetReference {
  const { asset_id: assetId, mime_type: mimeType, byte_length: byteLength } = row;
  if (
    typeof assetId !== 'string' ||
    typeof mimeType !== 'string' ||
    typeof byteLength !== 'number'
  ) {
    throw new TypeError('Invalid board asset metadata.');
  }

  return {
    assetId,
    src: assetSource(boardId, assetId),
    mediaType: publicMimeType(mimeType),
    byteLength,
  };
}

export function isActiveBoardOwner(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
): boolean {
  return readBoardAccess(connection, boardId, actorId)?.isOwner === true;
}

export function listBoardAssets(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  cursor: string,
  limit: number,
): BoardAssetPage | undefined {
  if (!isActiveBoardOwner(connection, actorId, boardId)) {
    return undefined;
  }

  const rows = connection
    .prepare(`
    SELECT asset_id, mime_type, length(bytes) AS byte_length
    FROM board_archive_assets
    WHERE board_id = ? AND asset_id > ?
    ORDER BY asset_id
    LIMIT ?
  `)
    .all(boardId, cursor, limit + 1);
  const assets = rows.slice(0, limit).map((row) => reference(boardId, row));

  return { assets, nextCursor: rows.length > limit ? assets.at(-1)?.assetId : undefined };
}

function readRemoved(connection: SqliteConnection, boardId: string, assetId: string): boolean {
  return (
    connection
      .prepare(`
    SELECT 1 FROM board_removed_assets WHERE board_id = ? AND asset_id = ?
  `)
      .get(boardId, assetId) !== undefined
  );
}

export function importBoardAsset(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  assetId: string,
  signature: string,
  asset: ImportedArchiveAsset,
): BoardAssetImport | undefined {
  if (!isActiveBoardOwner(connection, actorId, boardId)) {
    return undefined;
  }

  const prior = connection
    .prepare('SELECT signature FROM board_asset_imports WHERE board_id = ? AND asset_id = ?')
    .get(boardId, assetId);

  if (prior && prior.signature !== signature) {
    return { kind: 'rejected', reason: 'commandIdReuse' };
  }

  if (!prior) {
    if (readRemoved(connection, boardId, assetId)) {
      return { kind: 'rejected', reason: 'commandIdReuse' };
    }

    const inserted = connection
      .prepare(`
        INSERT INTO board_archive_assets (board_id, asset_id, mime_type, bytes)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (board_id, asset_id) DO NOTHING
      `)
      .run(boardId, assetId, asset.mimeType, asset.bytes);

    if (Number(inserted.changes) !== 1) {
      return { kind: 'rejected', reason: 'commandIdReuse' };
    }

    connection
      .prepare('INSERT INTO board_asset_imports (board_id, asset_id, signature) VALUES (?, ?, ?)')
      .run(boardId, assetId, signature);
  }

  const existing = connection
    .prepare(`
    SELECT asset_id, mime_type, length(bytes) AS byte_length
    FROM board_archive_assets
    WHERE board_id = ? AND asset_id = ?
  `)
    .get(boardId, assetId);

  return existing
    ? { kind: 'asset', asset: reference(boardId, existing) }
    : { kind: 'rejected', reason: 'notFound' };
}

function hasSuggestionReference(
  connection: SqliteConnection,
  boardId: string,
  source: string,
  check: SuggestionAssetReferenceCheck,
): boolean {
  const query = connection.prepare(`
    SELECT edit_kind AS kind, edit_bytes AS bytes
    FROM board_suggestion_options
    WHERE board_id = ?1 AND instr(edit_bytes, CAST(?2 AS BLOB)) > 0
    UNION ALL
    SELECT json_extract(edit.value, '$.kind'), json_extract(edit.value, '$.bytes')
    FROM board_suggestion_option_plans AS plan
    CROSS JOIN json_each(plan.plan_json, '$.additionalEdits') AS edit
    WHERE plan.board_id = ?1
  `);

  for (const { kind, bytes: storedBytes } of query.iterate(boardId, source)) {
    if (kind !== 'geometry' && kind !== 'content') {
      throw new Error('Invalid saved suggestion edit kind.');
    }

    const bytes =
      typeof storedBytes === 'string'
        ? Uint8Array.from(atob(storedBytes), (byte) => byte.charCodeAt(0))
        : storedBytes;

    if (!(bytes instanceof Uint8Array)) {
      throw new Error('Invalid saved suggestion edit bytes.');
    }
    if (check({ kind, bytes }, source)) {
      return true;
    }
  }

  return false;
}

function hasReference(connection: SqliteConnection, boardId: string, source: string): boolean {
  const payloads = connection.prepare(`
    SELECT body_kind, body_json FROM object_payloads WHERE board_id = ?1 AND instr(body_json, ?2) > 0
    UNION ALL
    SELECT body_kind, body_json FROM board_history_payloads WHERE board_id = ?1 AND instr(body_json, ?2) > 0
    UNION ALL
    SELECT 'embed', embed_json FROM board_converted_embed_sources WHERE board_id = ?1 AND instr(embed_json, ?2) > 0
  `);

  for (const { body_kind: kind, body_json: json } of payloads.iterate(boardId, source)) {
    if (typeof kind !== 'string' || typeof json !== 'string') {
      throw new Error('Invalid stored board payload.');
    }

    const value: unknown = JSON.parse(json);
    if (hasPayloadAssetReference(kind, value, source)) {
      return true;
    }
  }

  const messages = connection.prepare(`
    SELECT text FROM feedback_messages WHERE board_id = ?1 AND instr(text, ?2) > 0
  `);

  for (const { text } of messages.iterate(boardId, source)) {
    if (typeof text !== 'string') {
      throw new Error('Invalid stored feedback text.');
    }
    if (hasAssetTextReference(text, source)) {
      return true;
    }
  }

  return false;
}

export function deleteBoardAsset(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  assetId: string,
  checkSuggestionAsset: SuggestionAssetReferenceCheck,
): BoardAssetRemoval | undefined {
  if (!isActiveBoardOwner(connection, actorId, boardId)) {
    return undefined;
  }

  const existing = connection
    .prepare(`
    SELECT 1 FROM board_archive_assets WHERE board_id = ? AND asset_id = ?
  `)
    .get(boardId, assetId);

  if (!existing) {
    return readRemoved(connection, boardId, assetId)
      ? { kind: 'removed', assetId }
      : { kind: 'rejected', reason: 'notFound' };
  }

  const source = assetSource(boardId, assetId);
  if (
    hasReference(connection, boardId, source) ||
    hasSuggestionReference(connection, boardId, source, checkSuggestionAsset)
  ) {
    return { kind: 'rejected', reason: 'referenceInUse' };
  }

  connection
    .prepare(`
    INSERT INTO board_removed_assets (board_id, asset_id, mime_type, bytes)
    SELECT board_id, asset_id, mime_type, bytes FROM board_archive_assets
    WHERE board_id = ? AND asset_id = ?
    ON CONFLICT (board_id, asset_id) DO UPDATE SET mime_type = excluded.mime_type, bytes = excluded.bytes
  `)
    .run(boardId, assetId);
  connection
    .prepare(`
    DELETE FROM board_archive_assets WHERE board_id = ? AND asset_id = ?
  `)
    .run(boardId, assetId);

  return { kind: 'removed', assetId };
}
