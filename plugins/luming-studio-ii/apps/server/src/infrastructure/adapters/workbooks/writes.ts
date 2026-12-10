import {
  WorkbookError,
  encodeWorkbook,
  type WorkbookEntryChange,
  type WorkbookSheet,
  type WorkbookSnapshot,
} from '../../../modules/workbooks/domain/index.js';
import type {
  CreateWorkbook,
  ManageWorkbook,
  WriteWorkbook,
} from '../../../modules/workbooks/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { saveWorkbookCardPreview } from './card-preview.js';
import {
  assignInitialPurposes,
  folderAfterPurge,
  moveTarget,
  preparePlacement,
  removeWorkPurposes,
} from '../library-placement/index.js';
import {
  activeWorkbook,
  findWorkbook,
  folderExists,
  readSheets,
  requireWorkbook,
  type StoredWorkbook,
} from './storage.js';

type FolderChange =
  | { readonly kind: 'move'; readonly folderId?: string | undefined }
  | { readonly kind: 'trash' | 'restore' };

export type RememberRestoredWorkbookFolder = (
  db: SqliteConnection,
  actorId: string,
  workbookId: string,
  originalFolder: string,
  destination: string | undefined,
) => void;

function saveRevision(
  db: SqliteConnection,
  workbookId: string,
  revision: bigint,
  sheets: readonly WorkbookSheet[],
  atMillis: bigint,
) {
  db.prepare(
    'INSERT INTO workbook_revisions (workbook_id, revision, content, updated_at_millis) VALUES (?, ?, ?, ?)',
  ).run(workbookId, revision, encodeWorkbook(sheets), atMillis);
  saveWorkbookCardPreview(db, workbookId, revision, sheets[0]);
}

function requireFolder(db: SqliteConnection, actorId: string, folderId?: string) {
  if (!folderExists(db, actorId, folderId)) {
    throw new WorkbookError('folderNotFound', '找不到指定的作品文件夹。');
  }
}

export function createWorkbook(db: SqliteConnection, command: CreateWorkbook): WorkbookSnapshot {
  const { actorId, atMillis, title } = command;
  requireFolder(db, actorId, command.folderId);
  const placement = preparePlacement(db, actorId, command, command.folderId);
  const { workbookId, sheets } = command.initialize();
  db.prepare(`INSERT INTO workbooks (workbook_id, owner_actor_id, title, updated_at_millis, folder_id)
      VALUES (?, ?, ?, ?, ?)`).run(
    workbookId,
    actorId,
    title,
    atMillis,
    placement.folderId ?? null,
  );
  const saved = assignInitialPurposes(db, actorId, 'workbook', workbookId, placement);
  saveRevision(db, workbookId, 0n, sheets, atMillis);
  return {
    workbookId,
    title,
    revision: 0n,
    entryVersion: 0n,
    pinned: false,
    updatedAtMillis: atMillis,
    folderId: saved.folderId,
    projectId: saved.projectId,
    tagIds: saved.purposes?.map(({ purposeId }) => purposeId) ?? [],
    sheets,
  };
}

export function updateWorkbook(db: SqliteConnection, command: WriteWorkbook): WorkbookSnapshot {
  const { actorId, workbookId, expectedRevision, atMillis } = command;
  const current = activeWorkbook(db, actorId, workbookId);
  if (current.revision !== expectedRevision) {
    throw new WorkbookError('versionConflict', '工作簿已经更新，请重新读取后重试。');
  }

  const sheets = command.update(current.sheets);
  const revision = current.revision + 1n;
  saveRevision(db, workbookId, revision, sheets, atMillis);
  db.prepare('UPDATE workbooks SET head_revision=?, updated_at_millis=? WHERE workbook_id=?').run(
    revision,
    atMillis,
    workbookId,
  );

  return { ...current, revision, updatedAtMillis: atMillis, sheets };
}

function inheritedTrash(db: SqliteConnection, actorId: string, workbookId: string) {
  return (
    db
      .prepare(
        "SELECT 1 FROM catalog_folder_batch_works WHERE actor_id=? AND kind='workbook' AND work_id=? AND inherited=1",
      )
      .get(actorId, workbookId) !== undefined
  );
}

function canChange(current: StoredWorkbook, kind: WorkbookEntryChange['kind']) {
  const trashed = current.trashedAtMillis !== undefined;
  return kind === 'restore' || kind === 'purge' ? trashed : !trashed;
}

function trashTimestamp(current: StoredWorkbook, change: WorkbookEntryChange, atMillis: bigint) {
  switch (change.kind) {
    case 'trash':
      return atMillis;
    case 'restore':
      return null;
    case 'move':
    case 'title':
    case 'pinned':
    case 'purge':
      return current.trashedAtMillis ?? null;
  }
}

function setEntry(
  db: SqliteConnection,
  current: StoredWorkbook,
  change: WorkbookEntryChange,
  atMillis: bigint,
  folderId: string | undefined,
): boolean {
  const result = db
    .prepare(`UPDATE workbooks SET title=?, pinned=?, folder_id=?, updated_at_millis=?,
    entry_version=entry_version+1, trashed_at_millis=? WHERE workbook_id=? AND entry_version=?`)
    .run(
      change.kind === 'title' ? change.title : current.title,
      (change.kind === 'pinned' ? change.pinned : current.pinned) ? 1 : 0,
      folderId ?? null,
      atMillis,
      trashTimestamp(current, change, atMillis),
      current.workbookId,
      current.entryVersion,
    );

  return Number(result.changes) === 1;
}

export function changeFolderWorkbook(
  db: SqliteConnection,
  actorId: string,
  workbookId: string,
  change: FolderChange,
  atMillis: bigint,
): boolean {
  const current = findWorkbook(db, actorId, workbookId);
  if (!current || (change.kind !== 'move' && !canChange(current, change.kind))) {
    return false;
  }

  const folderId = change.kind === 'move' ? change.folderId : current.folderId;
  return setEntry(db, current, change, atMillis, folderId);
}

export function purgeWorkbook(
  db: SqliteConnection,
  actorId: string,
  workbookId: string,
  entryVersion: bigint,
): boolean {
  const result = db
    .prepare(`DELETE FROM workbooks
    WHERE owner_actor_id=? AND workbook_id=? AND entry_version=? AND trashed_at_millis IS NOT NULL`)
    .run(actorId, workbookId, entryVersion);

  if (Number(result.changes) !== 1) {
    return false;
  }

  removeWorkPurposes(db, 'workbook', workbookId);
  db.prepare(
    'UPDATE workbook_commands SET entry_json=NULL, revision=NULL WHERE owner_actor_id=? AND workbook_id=?',
  ).run(actorId, workbookId);

  return true;
}

function entryFolder(
  db: SqliteConnection,
  actorId: string,
  current: StoredWorkbook,
  change: WorkbookEntryChange,
) {
  if (change.kind === 'restore') {
    const folderId = folderAfterPurge(db, actorId, current.folderId);
    if (!folderExists(db, actorId, folderId)) {
      throw new WorkbookError('invalidLifecycle', '请先恢复工作簿所在的文件夹。');
    }

    return folderId;
  }
  if (change.kind === 'move') {
    requireFolder(db, actorId, change.folderId ?? change.projectId);
    return moveTarget(db, actorId, current.folderId, change.folderId, change.projectId).folderId;
  }

  return current.folderId;
}

function versionConflict(): WorkbookError {
  return new WorkbookError('versionConflict', '工作簿目录信息已经更新，请重新读取。');
}

function removeWorkbook(
  db: SqliteConnection,
  current: StoredWorkbook,
  command: ManageWorkbook,
): WorkbookSnapshot {
  if (!purgeWorkbook(db, command.actorId, current.workbookId, command.expectedEntryVersion)) {
    throw versionConflict();
  }

  return {
    workbookId: current.workbookId,
    title: '',
    pinned: false,
    revision: current.revision,
    updatedAtMillis: command.atMillis,
    entryVersion: current.entryVersion + 1n,
    tagIds: [],
    sheets: [],
  };
}

export function manageWorkbook(
  db: SqliteConnection,
  command: ManageWorkbook,
  rememberRestoredFolder: RememberRestoredWorkbookFolder,
): WorkbookSnapshot {
  const { actorId, workbookId, change, atMillis, expectedEntryVersion } = command;
  const current = requireWorkbook(db, actorId, workbookId);
  if (current.entryVersion !== expectedEntryVersion) {
    throw versionConflict();
  }

  const inherited =
    current.trashedAtMillis !== undefined && inheritedTrash(db, actorId, workbookId);

  if (inherited || !canChange(current, change.kind)) {
    throw new WorkbookError('invalidLifecycle', '当前工作簿状态不支持这项操作。');
  }
  if (change.kind === 'purge') {
    return removeWorkbook(db, current, command);
  }

  const folderId = entryFolder(db, actorId, current, change);
  if (!setEntry(db, current, change, atMillis, folderId)) {
    throw versionConflict();
  }

  if (change.kind === 'restore' && current.folderId && current.folderId !== folderId) {
    rememberRestoredFolder(db, actorId, workbookId, current.folderId, folderId);
  }

  return {
    ...requireWorkbook(db, actorId, workbookId),
    sheets: readSheets(db, workbookId, current.revision),
  };
}
