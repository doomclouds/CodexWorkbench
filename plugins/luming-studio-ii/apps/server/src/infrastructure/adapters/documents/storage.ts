import { DocumentError, type DocumentEntry } from '../../../modules/documents/domain/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readPlacement } from '../library-placement/index.js';

interface StoredDocument {
  readonly entry: DocumentEntry;
  readonly trashedAtMillis: bigint | null;
}

function storedDocument(db: SqliteConnection, actorId: string, row: SqliteRow): StoredDocument {
  const documentId = String(row.document_id);
  const folderId = typeof row.folder_id === 'string' ? row.folder_id : undefined;

  return {
    entry: {
      ...readPlacement(db, actorId, 'document', documentId, folderId),
      documentId,
      title: String(row.title),
      updatedAtMillis: row.updated_at_millis as bigint,
      entryVersion: row.entry_version as bigint,
      headRevision: row.head_revision as bigint,
      pinned: Boolean(row.pinned),
    },
    trashedAtMillis: row.trashed_at_millis as bigint | null,
  };
}

export function findDocument(db: SqliteConnection, actorId: string, documentId: string) {
  const query = db.prepare('SELECT * FROM documents WHERE owner_actor_id=? AND document_id=?');
  query.setReadBigInts(true);
  const row = query.get(actorId, documentId);

  return row && storedDocument(db, actorId, row);
}

export function requireDocument(db: SqliteConnection, actorId: string, documentId: string) {
  const found = findDocument(db, actorId, documentId);
  if (!found) {
    throw new DocumentError('notFound', '找不到这份文档。');
  }

  return found;
}

export function activeDocument(db: SqliteConnection, actorId: string, documentId: string) {
  const found = requireDocument(db, actorId, documentId);
  if (found.trashedAtMillis !== null) {
    throw new DocumentError('notFound', '找不到这份文档。');
  }

  return found.entry;
}

export function readRevision(db: SqliteConnection, documentId: string, revision: bigint) {
  const match = db
    .prepare('SELECT content FROM document_revisions WHERE document_id=? AND revision=?')
    .get(documentId, revision);

  if (typeof match?.content !== 'string') {
    throw new DocumentError('notFound', '找不到这份文档的指定版本。');
  }

  return match.content;
}

export function listRevisions(
  db: SqliteConnection,
  documentId: string,
  before: bigint | undefined,
  pageSize: number,
) {
  const query = db.prepare(`SELECT revision, updated_at_millis FROM document_revisions
    WHERE document_id=? AND (? IS NULL OR revision<?) ORDER BY revision DESC LIMIT ?`);
  query.setReadBigInts(true);

  return query.all(documentId, before ?? null, before ?? null, pageSize).map((row) => ({
    revision: row.revision as bigint,
    updatedAtMillis: row.updated_at_millis as bigint,
  }));
}

export function readTrashedFolderDocuments(
  db: SqliteConnection,
  actorId: string,
  ids: readonly string[],
  atMillis: number,
) {
  const query = db.prepare(`SELECT document_id, folder_id, entry_version, title FROM documents
    WHERE owner_actor_id=? AND trashed_at_millis=? AND folder_id IS NOT NULL
      AND document_id IN (SELECT value FROM json_each(?)) ORDER BY document_id`);
  query.setReadBigInts(true);

  return query.all(actorId, atMillis, JSON.stringify(ids)).map((row) => ({
    id: String(row.document_id),
    folderId: String(row.folder_id),
    title: String(row.title),
    entryVersion: row.entry_version as bigint,
  }));
}
