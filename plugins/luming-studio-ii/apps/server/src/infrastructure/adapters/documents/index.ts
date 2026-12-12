import type { RememberRestoredFolder } from '../library-placement/index.js';
import { DocumentError, type DocumentEntry } from '../../../modules/documents/domain/index.js';
import type {
  CreateDocument,
  DocumentRepository,
  ManageDocument,
  WriteDocument,
} from '../../../modules/documents/ports/index.js';
import type { SqliteConnection, SqliteDatabase } from '../../platform/index.js';
import { migrateDocuments } from './schema.js';
import { activeDocument, listRevisions, readRevision } from './storage.js';
import { createDocument, manageDocument, updateDocument } from './writes.js';

export { readTrashedFolderDocuments } from './storage.js';
export { changeFolderDocument, purgeDocument } from './writes.js';
export { exportDocument } from './export.js';

type Command = CreateDocument | WriteDocument | ManageDocument;

interface Receipt {
  readonly entry?: DocumentEntry | undefined;
  readonly revision?: bigint;
}

const bigintFields = new Set(['version', 'entryVersion', 'updatedAtMillis', 'headRevision']);

function replayReceipt(
  db: SqliteConnection,
  { actorId, commandId, fingerprint }: Command,
): Receipt | undefined {
  const query = db.prepare(`SELECT fingerprint, entry_json, revision FROM document_commands
    WHERE owner_actor_id=? AND command_id=?`);
  query.setReadBigInts(true);
  const earlier = query.get(actorId, commandId);
  if (!earlier) {
    return;
  }
  if (earlier.fingerprint !== fingerprint) {
    throw new DocumentError('commandConflict', '此操作编号已用于其他文档操作。');
  }

  const entry =
    typeof earlier.entry_json === 'string'
      ? (JSON.parse(earlier.entry_json, (key, value: unknown) =>
          bigintFields.has(key) && typeof value === 'string' ? BigInt(value) : value,
        ) as DocumentEntry)
      : undefined;

  return { entry, ...(typeof earlier.revision === 'bigint' && { revision: earlier.revision }) };
}

function recordReceipt(db: SqliteConnection, command: Command, receipt: Receipt) {
  const json =
    receipt.entry &&
    JSON.stringify(receipt.entry, (_key, value: unknown) =>
      typeof value === 'bigint' ? String(value) : value,
    );
  db.prepare(`INSERT INTO document_commands
    (owner_actor_id, command_id, fingerprint, document_id, revision, entry_json)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    command.actorId,
    command.commandId,
    command.fingerprint,
    command.documentId,
    receipt.revision ?? null,
    json ?? null,
  );
}

function savedSnapshot(db: SqliteConnection, receipt: Receipt) {
  if (!receipt.entry || receipt.revision === undefined) {
    throw new DocumentError('notFound', '该操作关联的文档已被删除。');
  }

  return {
    entry: receipt.entry,
    revision: receipt.revision,
    blocksJson: readRevision(db, receipt.entry.documentId, receipt.revision),
  };
}

export function createDocumentRepository(
  database: SqliteDatabase,
  rememberRestored: RememberRestoredFolder,
  onCommitted: () => void,
): DocumentRepository {
  database.write(migrateDocuments);

  function write<T>(
    command: Command,
    apply: (connection: SqliteConnection) => Receipt,
    reply: (connection: SqliteConnection, receipt: Receipt) => T,
  ) {
    const result = database.write((connection) => {
      const earlier = replayReceipt(connection, command);
      if (earlier) {
        return { response: reply(connection, earlier), changed: false };
      }

      const receipt = apply(connection);
      recordReceipt(
        connection,
        { ...command, documentId: receipt.entry?.documentId ?? command.documentId },
        receipt,
      );

      return { response: reply(connection, receipt), changed: true };
    });

    if (result.changed) {
      onCommitted();
    }

    return result.response;
  }

  return {
    create: (command) => write(command, (db) => createDocument(db, command), savedSnapshot),
    update: (command) => write(command, (db) => updateDocument(db, command), savedSnapshot),
    get: (actorId, documentId, at) =>
      database.read((db) => {
        const entry = activeDocument(db, actorId, documentId);
        return savedSnapshot(db, { entry, revision: at ?? entry.headRevision });
      }),
    listRevisions: (actorId, documentId, before, limit) =>
      database.read((db) => {
        activeDocument(db, actorId, documentId);

        return listRevisions(db, documentId, before, limit);
      }),
    manage: (command) =>
      write(
        command,
        (db) => ({ entry: manageDocument(db, command, rememberRestored) }),
        (_db, { entry }) => entry,
      ),
  };
}
