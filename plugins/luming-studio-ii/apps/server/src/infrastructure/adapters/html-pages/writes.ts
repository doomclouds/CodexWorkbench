import {
  preparePlacement,
  assignInitialPurposes,
  moveTarget,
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
import {
  findPage,
  findStoredPage,
  folderExists,
  writeRevision,
  type StoredPage,
} from './storage.js';

type CreatePage = Extract<HtmlPageWrite, { kind: 'create' }>;
type SavePage = Extract<HtmlPageWrite, { kind: 'save' }>;
type ManagePage = Extract<HtmlPageWrite, { kind: 'manage' }>;
type FolderChange =
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' };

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

function updatesEntry(change: HtmlPageChange, isTrashed: boolean): boolean {
  return change.kind === 'restore' || change.kind === 'purge' ? isTrashed : !isTrashed;
}

function changedEntry(
  entry: HtmlPageEntry,
  change: HtmlPageChange,
  atMillis: bigint,
): HtmlPageEntry {
  return {
    pageId: entry.pageId,
    title: change.kind === 'title' ? change.title : entry.title,
    pinned: change.kind === 'pinned' ? change.pinned : entry.pinned,
    folderId: change.kind === 'move' ? change.folderId : entry.folderId,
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
): HtmlPageEntry | undefined {
  const entry = changedEntry(current.entry, change, atMillis);
  let trashedAtMillis = current.trashedAtMillis;
  if (change.kind === 'trash') {
    trashedAtMillis = atMillis;
  } else if (change.kind === 'restore') {
    trashedAtMillis = null;
  }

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
  if (change.kind !== 'move' && !updatesEntry(change, current.trashedAtMillis !== null)) {
    return false;
  }

  return updateEntry(connection, actorId, current, change, atMillis) !== undefined;
}

function purgePage(connection: SqliteConnection, command: ManagePage, entry: HtmlPageEntry) {
  const removed = connection
    .prepare(
      `DELETE FROM html_pages
        WHERE owner_actor_id = ? AND page_id = ? AND entry_version = ? AND trashed_at_millis IS NOT NULL`,
    )
    .run(command.actorId, command.pageId, command.expectedEntryVersion);

  if (Number(removed.changes) !== 1) {
    return rejected('versionConflict');
  }

  removeWorkPurposes(connection, 'htmlPage', command.pageId);
  forgetPurgedSnapshots(connection, command.actorId, command.pageId);
  return {
    kind: 'committed' as const,
    entry: { ...entry, title: '', pinned: false, folderId: undefined },
  };
}

function managePage(connection: SqliteConnection, command: ManagePage): HtmlPageWriteResult {
  const current = findStoredPage(connection, command.actorId, command.pageId);
  if (!current) {
    return rejected('notFound');
  }
  if (current.entry.entryVersion !== command.expectedEntryVersion) {
    return rejected('versionConflict');
  }

  const { change } = command;
  if (current.trashedAtMillis !== null) {
    const inherited = connection
      .prepare(
        "SELECT 1 FROM catalog_folder_batch_works WHERE actor_id=? AND kind='htmlPage' AND work_id=? AND inherited=1",
      )
      .get(command.actorId, command.pageId);

    if (
      inherited ||
      (change.kind === 'restore' &&
        !folderExists(connection, command.actorId, current.entry.folderId))
    ) {
      return rejected('invalidLifecycle');
    }
  }
  if (!updatesEntry(change, current.trashedAtMillis !== null)) {
    return rejected('invalidLifecycle');
  }
  if (change.kind === 'move' && !folderExists(connection, command.actorId, change.folderId)) {
    return rejected('folderNotFound');
  }
  if (change.kind === 'purge') {
    return purgePage(connection, command, changedEntry(current.entry, change, command.atMillis));
  }

  const resolvedChange: HtmlPageChange =
    change.kind === 'move'
      ? {
          kind: 'move',
          folderId: moveTarget(
            connection,
            command.actorId,
            current.entry.folderId,
            change.folderId,
            change.projectId,
          ).folderId,
        }
      : change;
  const entry = updateEntry(connection, command.actorId, current, resolvedChange, command.atMillis);

  return entry
    ? {
        kind: 'committed',
        entry: {
          ...entry,
          ...readPlacement(connection, command.actorId, 'htmlPage', command.pageId, entry.folderId),
        },
      }
    : rejected('versionConflict');
}

function applyWrite(connection: SqliteConnection, command: HtmlPageWrite): HtmlPageWriteResult {
  switch (command.kind) {
    case 'create':
      return insertPage(connection, command);
    case 'save':
      return savePage(connection, command);
    case 'manage':
      return managePage(connection, command);
  }
}

export function writeHtmlPage(
  connection: SqliteConnection,
  command: HtmlPageWrite,
): HtmlPageWriteResult {
  const prior = replay(connection, command);
  if (prior) {
    return prior;
  }

  const result = applyWrite(connection, command);
  if (result.kind === 'committed') {
    recordReceipt(connection, command, result);
  }

  return result;
}
