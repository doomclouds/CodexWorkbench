import { parseDocumentContent } from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import type { SqliteConnection } from '../../platform/index.js';
import { documentPreviewJson } from './preview.js';

const documentSchema = `
  CREATE TABLE IF NOT EXISTS documents (
    document_id TEXT PRIMARY KEY NOT NULL,
    owner_actor_id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated_at_millis INTEGER NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    entry_version INTEGER NOT NULL DEFAULT 0 CHECK (entry_version >= 0),
    trashed_at_millis INTEGER,
    folder_id TEXT,
    head_revision INTEGER NOT NULL DEFAULT 0 CHECK (head_revision >= 0),
    preview_json TEXT,
    FOREIGN KEY (owner_actor_id, folder_id) REFERENCES catalog_folders (actor_id, folder_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS documents_by_owner
    ON documents (owner_actor_id, trashed_at_millis, folder_id, pinned, updated_at_millis);

  CREATE TABLE IF NOT EXISTS document_revisions (
    document_id TEXT NOT NULL REFERENCES documents (document_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    content TEXT NOT NULL,
    updated_at_millis INTEGER NOT NULL,
    PRIMARY KEY (document_id, revision)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS document_commands (
    owner_actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    document_id TEXT NOT NULL,
    revision INTEGER,
    entry_json TEXT,
    PRIMARY KEY (owner_actor_id, command_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS document_commands_by_id
    ON document_commands (owner_actor_id, document_id);
`;

export function migrateDocuments(db: SqliteConnection): void {
  db.exec(documentSchema);
  const columns = db.prepare('PRAGMA table_info(documents)').all();
  if (columns.some(({ name }) => name === 'preview_json')) {
    return;
  }

  db.exec('ALTER TABLE documents ADD COLUMN preview_json TEXT');
  const list = db.prepare(`SELECT d.document_id, r.content
    FROM documents d JOIN document_revisions r
      ON r.document_id=d.document_id AND r.revision=d.head_revision
    WHERE d.document_id>? ORDER BY d.document_id LIMIT 16`);
  const store = db.prepare('UPDATE documents SET preview_json=? WHERE document_id=?');
  let after = '';
  while (true) {
    const batch = list.all(after);
    if (!batch.length) {
      break;
    }

    for (const row of batch) {
      after = String(row.document_id);
      const content = parseDocumentContent(JSON.parse(String(row.content)));
      store.run(documentPreviewJson(content), after);
    }
  }
}
