import {
  preparePlacement,
  assignInitialPurposes,
  moveTarget,
  type FolderChange,
  type RememberRestoredFolder,
  folderExists,
  inheritedTrash,
  allowsEntryChange,
  trashTimestamp,
  folderAfterPurge,
  readPlacement,
  removeWorkPurposes,
} from '../library-placement/index.js';
import type {
  HtmlPageChange,
  HtmlPageEntry,
  HtmlPageWrite,
  HtmlPageWriteResult,
} from '../../../modules/html-pages/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { forgetPurgedSnapshots, recordReceipt, rejected, replay } from './receipts.js';
import { findPage, findStoredPage, writeRevision, type StoredPage } from './storage.js';

type CreatePage = Extract<HtmlPageWrite, { kind: 'create' }>;
type SavePage = Extract<HtmlPageWrite, { kind: 'save' }>;
type ManagePage = Extract<HtmlPageWrite, { kind: 'manage' }>;

function insertPage(connection: SqliteConnection, command: CreatePage): HtmlPageWriteResult {
  if (!folderExists(connection, command.actorId, command.folderId)) {
    return rejected('folderNotFound');
  }

  const placement = preparePlacement(connection, command.actorId, command, command.folderId);
  const pageId = command.createPageId();
  const entry: HtmlPageEntry = {
    pageId,
    title: command.title,
    updatedAtMillis: command.atMillis,
    entryVersion: 0n,
    pinned: false,
    ...placement,
  };
  connection
    .prepare(
      `INSERT INTO html_pages
          (page_id, owner_actor_id, title, updated_at_millis, pinned, entry_version, folder_id, head_revision)
        VALUES (?, ?, ?, ?, 0, 0, ?, 0)`,
    )
    .run(pageId, command.actorId, entry.title, entry.updatedAtMillis, entry.folderId ?? null);

  const savedPlacement = assignInitialPurposes(
    connection,
    command.actorId,
    'htmlPage',
    pageId,
    placement,
  );

  if (command.starter) {
    connection.prepare('INSERT INTO html_page_starters VALUES (?)').run(pageId);
  }
  writeRevision(connection, pageId, 0n, command.atMillis, command.source);

  return {
    kind: 'committed',
    entry: { ...entry, ...savedPlacement },
    body: { revision: 0n, source: command.source },
  };
}

function savePage(connection: SqliteConnection, command: SavePage): HtmlPageWriteResult {
  const current = findPage(connection, command.actorId, command.pageId);
  if (!current || current.trashedAtMillis !== null) {
    return rejected('notFound');
  }
  if (current.headRevision !== command.expectedRevision) {
    return rejected('versionConflict');
  }

  const revision = current.headRevision + 1n;
  const updated = connection
    .prepare(
      `UPDATE html_pages SET head_revision = ?, updated_at_millis = ?
        WHERE owner_actor_id = ? AND page_id = ? AND head_revision = ? AND trashed_at_millis IS NULL`,
    )
    .run(revision, command.atMillis, command.actorId, command.pageId, command.expectedRevision);

  if (Number(updated.changes) !== 1) {
    return rejected('versionConflict');
  }

  writeRevision(connection, command.pageId, revision, command.atMillis, command.source);
  return {
    kind: 'committed',
    entry: { ...current.entry, updatedAtMillis: command.atMillis },
    body: { revision, source: command.source },
  };
}

function changedEntry(
  entry: HtmlPageEntry,
  change: HtmlPageChange,
  atMillis: bigint,
  folderId: string | undefined,
): HtmlPageEntry {
  return {
    pageId: entry.pageId,
    title: change.kind === 'title' ? change.title : entry.title,
    pinned: change.kind === 'pinned' ? change.pinned : entry.pinned,
    folderId,
    updatedAtMillis: atMillis,
    entryVersion: entry.entryVersion + 1n,
  };
}

function updateEntry(
  connection: SqliteConnection,
  actorId: string,
  current: StoredPage,
  change: HtmlPageChange,
  atMillis: bigint,
  folderId: string | undefined,
): HtmlPageEntry | undefined {
  const entry = changedEntry(current.entry, change, atMillis, folderId);
  const trashedAtMillis = trashTimestamp(change.kind, current.trashedAtMillis, atMillis);
  const updated = connection
    .prepare(
      `UPDATE html_pages SET title = ?, pinned = ?, folder_id = ?, updated_at_millis = ?,
          entry_version = ?, trashed_at_millis = ?
        WHERE owner_actor_id = ? AND page_id = ? AND entry_version = ?`,
    )
    .run(
      entry.title,
      entry.pinned ? 1 : 0,
      entry.folderId ?? null,
      entry.updatedAtMillis,
      entry.entryVersion,
      trashedAtMillis,
      actorId,
      entry.pageId,
      current.entry.entryVersion,
    );

  return Number(updated.changes) === 1 ? entry : undefined;
}

export function changeHtmlPageInFolder(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
  change: FolderChange,
  atMillis: bigint,
): boolean {
  const current = findStoredPage(connection, actorId, pageId);
  if (!current) {
    return false;
  }
  if (change.kind !== 'move' && !allowsEntryChange(change.kind, current.trashedAtMillis !== null)) {
    return false;
  }

  const folderId = change.kind === 'move' ? change.folderId : current.entry.folderId;

  return updateEntry(connection, actorId, current, change, atMillis, folderId) !== undefined;
}

export function purgeHtmlPage(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
  expectedEntryVersion: bigint,
): boolean {
  const removed = connection
    .prepare(
      `DELETE FROM html_pages
        WHERE owner_actor_id = ? AND page_id = ? AND entry_version = ? AND trashed_at_millis IS NOT NULL`,
    )
    .run(actorId, pageId, expectedEntryVersion);

  if (Number(removed.changes) !== 1) {
    return false;
  }

  removeWorkPurposes(connection, 'htmlPage', pageId);
  forgetPurgedSnapshots(connection, actorId, pageId);
  return true;
}

function managePage(
  connection: SqliteConnection,
  command: ManagePage,
  rememberRestoredFolder: RememberRestoredFolder,
): HtmlPageWriteResult {
  const { actorId, pageId, change, atMillis } = command;
  const current = findStoredPage(connection, actorId, pageId);
  if (!current) {
    return rejected('notFound');
  }
  if (current.entry.entryVersion !== command.expectedEntryVersion) {
    return rejected('versionConflict');
  }

  const originalFolder = current.entry.folderId;
  const folderId =
    change.kind === 'restore'
      ? folderAfterPurge(connection, actorId, originalFolder)
      : originalFolder;

  if (current.trashedAtMillis !== null) {
    const inherited = inheritedTrash(connection, actorId, 'htmlPage', pageId);

    if (inherited || (change.kind === 'restore' && !folderExists(connection, actorId, folderId))) {
      return rejected('invalidLifecycle');
    }
  }
  if (!allowsEntryChange(change.kind, current.trashedAtMillis !== null)) {
    return rejected('invalidLifecycle');
  }
  if (change.kind === 'move' && !folderExists(connection, actorId, change.folderId)) {
    return rejected('folderNotFound');
  }

  if (change.kind === 'purge') {
    if (!purgeHtmlPage(connection, actorId, pageId, command.expectedEntryVersion)) {
      return rejected('versionConflict');
    }

    return {
      kind: 'committed',
      entry: {
        ...changedEntry(current.entry, change, atMillis, undefined),
        title: '',
        pinned: false,
      },
    };
  }

  const destination =
    change.kind === 'move'
      ? moveTarget(connection, actorId, originalFolder, change.folderId, change.projectId).folderId
      : folderId;
  const entry = updateEntry(connection, actorId, current, change, atMillis, destination);

  if (entry && originalFolder && originalFolder !== folderId) {
    rememberRestoredFolder(connection, actorId, pageId, originalFolder, folderId);
  }

  return entry
    ? {
        kind: 'committed',
        entry: {
          ...entry,
          ...readPlacement(connection, actorId, 'htmlPage', pageId, entry.folderId),
        },
      }
    : rejected('versionConflict');
}

function applyWrite(
  connection: SqliteConnection,
  command: HtmlPageWrite,
  rememberRestoredFolder: RememberRestoredFolder,
): HtmlPageWriteResult {
  switch (command.kind) {
    case 'create':
      return insertPage(connection, command);
    case 'save':
      return savePage(connection, command);
    case 'manage':
      return managePage(connection, command, rememberRestoredFolder);
  }
}

export function writeHtmlPage(
  connection: SqliteConnection,
  command: HtmlPageWrite,
  rememberRestoredFolder: RememberRestoredFolder,
): HtmlPageWriteResult {
  const prior = replay(connection, command);
  if (prior) {
    return prior;
  }

  const result = applyWrite(connection, command, rememberRestoredFolder);
  if (result.kind === 'committed') {
    recordReceipt(connection, command, result);
  }

  return result;
}
