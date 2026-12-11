import {
  DocumentError,
  type DocumentChange,
  type DocumentEntry,
} from '../../../modules/documents/domain/index.js';
import type {
  CreateDocument,
  ManageDocument,
  WriteDocument,
} from '../../../modules/documents/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import {
  folderAfterPurge,
  moveTarget,
  preparePlacement,
  removeWorkPurposes,
} from '../library-placement/index.js';
import { activeDocument, findDocument, requireDocument } from './storage.js';
import { documentPreviewJson } from './preview.js';

type FolderChange =
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' };

export type RememberRestoredFolder = (
  db: SqliteConnection,
  actorId: string,
  documentId: string,
  original: string,
  destination: string | undefined,
) => void;

function requireFolder(db: SqliteConnection, actorId: string, folderId?: string) {
  if (folderId === undefined) {
    return;
  }

  const exists = db
    .prepare('SELECT 1 FROM catalog_active_folders WHERE actor_id=? AND folder_id=?')
    .get(actorId, folderId);

  if (!exists) {
    throw new DocumentError('notFound', '找不到指定的作品文件夹。');
  }
}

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
  requireFolder(db, actorId, command.folderId);
  const { folderId } = preparePlacement(db, actorId, command, command.folderId);
  db.prepare(`INSERT INTO documents
    (document_id, owner_actor_id, title, updated_at_millis, folder_id, preview_json)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    documentId,
    actorId,
    title,
    at,
    folderId ?? null,
    documentPreviewJson(blocksJson),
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
    WHERE document_id=?`).run(revision, at, documentPreviewJson(blocksJson), documentId);

  return { entry: { ...entry, headRevision: revision, updatedAtMillis: at }, revision, blocksJson };
}

function setEntry(
  db: SqliteConnection,
  entry: DocumentEntry,
  change: DocumentChange,
  at: bigint,
  folderId: string | undefined,
) {
  if (change.kind === 'trash') {
    db.prepare(
      'UPDATE documents SET trashed_at_millis=?, updated_at_millis=?, entry_version=entry_version+1 WHERE document_id=?',
    ).run(at, at, entry.documentId);

    return;
  }

  db.prepare(`UPDATE documents SET title=?, pinned=?, folder_id=?, updated_at_millis=?,
    entry_version=entry_version+1, trashed_at_millis=NULL WHERE document_id=?`).run(
    change.kind === 'title' ? change.title : entry.title,
    Number(change.kind === 'pinned' ? change.pinned : entry.pinned),
    folderId ?? null,
    at,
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
  if (!current || (change.kind !== 'move' && current.trashed === (change.kind === 'trash'))) {
    return false;
  }

  if (change.kind === 'move' && current.trashed) {
    db.prepare(
      'UPDATE documents SET folder_id=?, updated_at_millis=?, entry_version=entry_version+1 WHERE document_id=?',
    ).run(change.folderId ?? null, at, documentId);
  } else {
    const folder = change.kind === 'move' ? change.folderId : current.entry.folderId;
    setEntry(db, current.entry, change, at, folder);
  }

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

function inheritedTrash(db: SqliteConnection, actorId: string, documentId: string) {
  return db
    .prepare(`SELECT 1 FROM catalog_folder_batch_works
    WHERE actor_id=? AND kind='document' AND work_id=? AND inherited=1`)
    .get(actorId, documentId);
}

function targetFolder(
  db: SqliteConnection,
  actorId: string,
  entry: DocumentEntry,
  change: DocumentChange,
) {
  if (change.kind === 'restore') {
    const folder = folderAfterPurge(db, actorId, entry.folderId);
    requireFolder(db, actorId, folder);

    return folder;
  }

  if (change.kind === 'move') {
    requireFolder(db, actorId, change.folderId ?? change.projectId);

    return moveTarget(db, actorId, entry.folderId, change.folderId, change.projectId).folderId;
  }

  return entry.folderId;
}

export function manageDocument(
  db: SqliteConnection,
  command: ManageDocument,
  rememberRestored: RememberRestoredFolder,
) {
  const { actorId, documentId, expectedEntryVersion, change, at } = command;
  const { entry, trashed } = requireDocument(db, actorId, documentId);
  if (entry.entryVersion !== expectedEntryVersion) {
    throw new DocumentError('versionConflict', '文档目录信息已经更新，请重新读取。');
  }

  const requiresTrash = change.kind === 'restore' || change.kind === 'purge';
  if (requiresTrash !== trashed || (trashed && inheritedTrash(db, actorId, documentId))) {
    throw new DocumentError('invalidLifecycle', '文档当前状态不允许该操作，请检查所在文件夹。');
  }

  if (change.kind === 'purge') {
    purgeDocument(db, actorId, documentId, entry.entryVersion);
    return;
  }

  const folder = targetFolder(db, actorId, entry, change);
  setEntry(db, entry, change, at, folder);
  if (change.kind === 'restore' && entry.folderId && folder !== entry.folderId) {
    rememberRestored(db, actorId, documentId, entry.folderId, folder);
  }

  return requireDocument(db, actorId, documentId).entry;
}
