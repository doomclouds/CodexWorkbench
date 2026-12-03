import type {
  FeedbackContentSource,
  FeedbackContentTarget,
  FeedbackContentUnit,
} from '../../../modules/feedback/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readText, readUnsigned } from './stored-values.js';

function contentData(row: SqliteRow) {
  const data: unknown = JSON.parse(readText(row.body_json, 'body_json'));

  return data;
}

export function readContentSource(
  connection: SqliteConnection,
  boardId: string,
  target: FeedbackContentTarget,
): FeedbackContentSource | undefined {
  const statement = connection.prepare(`
    SELECT body_kind, payload_version, body_json
    FROM object_payloads
    WHERE board_id = ? AND object_id = ? AND body_kind IN ('document', 'todo')
  `);
  statement.setReadBigInts(true);
  const row = statement.get(boardId, target.objectId);
  if (!row) {
    return undefined;
  }

  const kind = readText(row.body_kind, 'body_kind');
  const payloadVersion = readUnsigned(row.payload_version, 'payload_version');
  const data = contentData(row);
  return { kind, payloadVersion, data };
}

function unitIds(value: unknown): readonly string[] {
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string')) {
    throw new Error('Invalid stored content anchor IDs.');
  }

  return value.map((id) => readText(id, 'content anchor identifier'));
}

export function decodeFeedbackContentUnit(raw: unknown): FeedbackContentUnit | undefined {
  const value: unknown = JSON.parse(readText(raw, 'content anchor'));
  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    throw new Error('Invalid stored content anchor.');
  }
  if (value.kind === 'document' && 'blockIds' in value) {
    return { kind: 'document', blockIds: unitIds(value.blockIds) };
  }
  if (value.kind === 'todo' && 'itemId' in value) {
    return { kind: 'todo', itemId: readText(value.itemId, 'task identifier') };
  }
  if (value.kind === 'html') {
    return undefined;
  }

  throw new Error('Invalid stored content anchor unit.');
}

export function encodeFeedbackContentUnit(unit: FeedbackContentUnit): string {
  return JSON.stringify(unit);
}
