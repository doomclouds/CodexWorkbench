import { DocumentError, type DocumentChange } from '../../../modules/documents/domain/index.js';
import type {
  CreateDocument,
  ManageDocument,
  WriteDocument,
} from '../../../modules/documents/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import {
  type FolderChange,
  type RememberRestoredFolder,
  folderExists,
  inheritedTrash,
  allowsEntryChange,
  entryDestination,
  trashTimestamp,
  preparePlacement,
  removeWorkPurposes,
} from '../library-placement/index.js';
import { activeDocument, findDocument, requireDocument } from './storage.js';
import { documentPreviewJson } from './preview.js';

function saveRevision(
  db: SqliteConnection,
  id: string,
  revision: bigint,
  json: string,
  at: bigint,
) {
  db.prepare(`INSERT INTO document_revisions (document_id, revision, content, updated_at_millis)
    VALUES (?, ?, ?, ?)`).run(id, revision, json, at);
}

export function createDocument(db: SqliteConnection, command: CreateDocument) {
  const { actorId, documentId, title, at, blocksJson } = command;
  if (!folderExists(db, actorId, command.folderId)) {
    throw new DocumentError('notFound', '找不到指定的作品文件夹。');
  }

  const { folderId } = preparePlacement(db, actorId, command, command.folderId);
  db.prepare(`INSERT INTO documents
    (document_id, owner_actor_id, title, updated_at_millis, folder_id, preview_json)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    documentId,
    actorId,
    title,
    at,
    folderId ?? null,
    documentPreviewJson(command.content),
  );
  saveRevision(db, documentId, 0n, blocksJson, at);

  return { entry: activeDocument(db, actorId, documentId), revision: 0n, blocksJson };
}

export function updateDocument(db: SqliteConnection, command: WriteDocument) {
  const { actorId, documentId, expectedRevision, blocksJson, at } = command;
  const entry = activeDocument(db, actorId, documentId);
  if (entry.headRevision !== expectedRevision) {
    throw new DocumentError('versionConflict', '文档已经更新，请重新读取后再保存。');
  }

  const revision = expectedRevision + 1n;
  saveRevision(db, documentId, revision, blocksJson, at);
  db.prepare(`UPDATE documents SET head_revision=?, updated_at_millis=?, preview_json=?
    WHERE document_id=?`).run(revision, at, documentPreviewJson(command.content), documentId);

  return { entry: { ...entry, headRevision: revision, updatedAtMillis: at }, revision, blocksJson };
}

function setEntry(
  db: SqliteConnection,
  { entry, trashedAtMillis }: ReturnType<typeof requireDocument>,
  change: DocumentChange,
  at: bigint,
  folderId: string | undefined,
) {
  db.prepare(`UPDATE documents SET title=?, pinned=?, folder_id=?, updated_at_millis=?,
    entry_version=entry_version+1, trashed_at_millis=? WHERE document_id=?`).run(
    change.kind === 'title' ? change.title : entry.title,
    Number(change.kind === 'pinned' ? change.pinned : entry.pinned),
    folderId ?? null,
    at,
    trashTimestamp(change.kind, trashedAtMillis, at),
    entry.documentId,
  );
}

export function changeFolderDocument(
  db: SqliteConnection,
  actorId: string,
  documentId: string,
  change: FolderChange,
  at: bigint,
) {
  const current = findDocument(db, actorId, documentId);
  if (
    !current ||
    (change.kind !== 'move' && !allowsEntryChange(change.kind, current.trashedAtMillis !== null))
  ) {
    return false;
  }

  const folder = change.kind === 'move' ? change.folderId : current.entry.folderId;
  setEntry(db, current, change, at, folder);

  return true;
}

export function purgeDocument(
  db: SqliteConnection,
  actorId: string,
  documentId: string,
  version: bigint,
) {
  const result = db
    .prepare(`DELETE FROM documents
    WHERE owner_actor_id=? AND document_id=? AND entry_version=? AND trashed_at_millis IS NOT NULL`)
    .run(actorId, documentId, version);

  if (!result.changes) {
    return false;
  }

  removeWorkPurposes(db, 'document', documentId);
  db.prepare(
    'UPDATE document_commands SET entry_json=NULL, revision=NULL WHERE owner_actor_id=? AND document_id=?',
  ).run(actorId, documentId);

  return true;
}

export function manageDocument(
  db: SqliteConnection,
  command: ManageDocument,
  rememberRestored: RememberRestoredFolder,
) {
  const { actorId, documentId, expectedEntryVersion, change, at } = command;
  const current = requireDocument(db, actorId, documentId);
  const { entry } = current;
  const trashed = current.trashedAtMillis !== null;
  if (entry.entryVersion !== expectedEntryVersion) {
    throw new DocumentError('versionConflict', '文档目录信息已经更新，请重新读取。');
  }
  if (
    !allowsEntryChange(change.kind, trashed) ||
    (trashed && inheritedTrash(db, actorId, 'document', documentId))
  ) {
    throw new DocumentError('invalidLifecycle', '文档当前状态不允许该操作，请检查所在文件夹。');
  }

  if (change.kind === 'purge') {
    purgeDocument(db, actorId, documentId, entry.entryVersion);
    return;
  }

  const destination = entryDestination(db, actorId, entry.folderId, change);
  if (!destination) {
    throw new DocumentError('notFound', '找不到指定的作品文件夹。');
  }

  const folder = destination.folderId;
  setEntry(db, current, change, at, folder);
  if (change.kind === 'restore' && entry.folderId && folder !== entry.folderId) {
    rememberRestored(db, actorId, documentId, entry.folderId, folder);
  }

  return requireDocument(db, actorId, documentId).entry;
}
