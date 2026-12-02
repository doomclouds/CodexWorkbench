import type { ConvertedEmbedSource } from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { decodePayload, storedText, storedVersion } from './stored-values.js';

export const convertedEmbedSourcesSchema = `
  CREATE TABLE IF NOT EXISTS board_converted_embed_sources (
    board_id TEXT NOT NULL REFERENCES boards (board_id) ON DELETE CASCADE,
    object_id TEXT NOT NULL,
    conversion_revision INTEGER NOT NULL CHECK (conversion_revision >= 0),
    payload_version INTEGER NOT NULL CHECK (payload_version >= 0),
    source_revision INTEGER NOT NULL CHECK (source_revision >= 0),
    embed_json TEXT NOT NULL CHECK (json_valid(embed_json)),
    PRIMARY KEY (board_id, object_id, conversion_revision)
  ) STRICT;
`;

export function storeConvertedEmbedSources(
  connection: SqliteConnection,
  boardId: string,
  sources: readonly ConvertedEmbedSource[],
) {
  if (sources.length === 0) {
    return;
  }

  const insert = connection.prepare(`
    INSERT INTO board_converted_embed_sources (
      board_id, object_id, conversion_revision, payload_version, source_revision, embed_json
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const source of sources) {
    insert.run(
      boardId,
      source.objectId,
      source.conversionRevision,
      source.payloadVersion,
      source.sourceRevision,
      JSON.stringify(source.embed),
    );
  }
}

function decodeConvertedEmbedSource(row: SqliteRow): ConvertedEmbedSource {
  return {
    objectId: storedText(row.object_id, 'object_id'),
    conversionRevision: storedVersion(row.conversion_revision, 'conversion_revision'),
    payloadVersion: storedVersion(row.payload_version, 'payload_version'),
    sourceRevision: storedVersion(row.source_revision, 'source_revision'),
    embed: decodePayload(row.embed_json),
  };
}

export function readConvertedEmbedSource(
  connection: SqliteConnection,
  boardId: string,
  objectId: string,
  conversionRevision?: bigint,
): ConvertedEmbedSource | undefined {
  const filter = conversionRevision === undefined ? '' : 'AND conversion_revision = ?';
  const query = connection.prepare(`
    SELECT object_id, conversion_revision, payload_version, source_revision, embed_json
    FROM board_converted_embed_sources
    WHERE board_id = ? AND object_id = ? ${filter}
    ORDER BY conversion_revision DESC
    LIMIT 1
  `);
  query.setReadBigInts(true);
  const row =
    conversionRevision === undefined
      ? query.get(boardId, objectId)
      : query.get(boardId, objectId, conversionRevision);

  return row ? decodeConvertedEmbedSource(row) : undefined;
}

export function listConvertedEmbedSources(
  connection: SqliteConnection,
  boardId: string,
  maximumBytes: bigint,
): readonly ConvertedEmbedSource[] | undefined {
  const budget = connection.prepare(`
    SELECT count(*) AS row_count, coalesce(sum(length(CAST(embed_json AS BLOB))), 0) AS bytes
    FROM board_converted_embed_sources WHERE board_id = ?
  `);
  budget.setReadBigInts(true);
  const counts = budget.get(boardId);
  if (
    storedVersion(counts?.row_count, 'row_count') > 4_000n ||
    storedVersion(counts?.bytes, 'bytes') > maximumBytes
  ) {
    return undefined;
  }

  const query = connection.prepare(`
    SELECT object_id, conversion_revision, payload_version, source_revision, embed_json
    FROM board_converted_embed_sources
    WHERE board_id = ?
    ORDER BY object_id, conversion_revision
  `);
  query.setReadBigInts(true);

  return query.all(boardId).map(decodeConvertedEmbedSource);
}
