import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type {
  DeletedCatalogFolder,
  FolderLifecycleRepository,
} from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteDatabase, SqliteRow } from '../../platform/index.js';
import {
  folderImpact,
  folderWorkKind,
  optionalString,
  storedString,
  type FolderWorkKind,
} from './folder-impact.js';
import { placeBoard, readFolder } from './folder-storage.js';
import { folderAfterPurge } from '../library-placement/index.js';
import { rememberRestoredLiftDestination } from './folder-lift-destinations.js';
import {
  differentFolderCommand,
  folderPurgeImpact,
  purgedFolderCommandUsed,
  purgeFolderBatch,
  replayPurgedFolderDelete,
  type PurgeFolderWork,
  type ReadTrashedFolderDocuments,
} from './folder-purge.js';

type BoardLifecycle = (
  db: SqliteConnection,
  actor: string,
  id: string,
  action: 'trash' | 'restore',
  now: number,
) => void;

type DocumentFolderChange =
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' };

export type ChangeFolderDocument = (
  db: SqliteConnection,
  actor: string,
  id: string,
  change: DocumentFolderChange,
  now: bigint,
) => boolean;

const batchWithOrigin = `SELECT b.*, o.project_name, o.path_json, o.same_name_siblings_json
  FROM catalog_folder_batches b
  LEFT JOIN catalog_folder_batch_origins o ON o.actor_id=b.actor_id AND o.batch_id=b.batch_id`;

function readBatch(row: SqliteRow): DeletedCatalogFolder {
  return {
    batchId: storedString(row.batch_id),
    folder: { folderId: storedString(row.folder_id), name: storedString(row.name) },
    parentFolderId: optionalString(row.parent_folder_id),
    recursive: row.recursive === 1,
    counts: {
      folders: Number(row.folder_count),
      boards: Number(row.board_count),
      htmlPages: Number(row.html_count),
      workbooks: Number(row.workbook_count),
      ...(Number(row.document_count) > 0 && { documents: Number(row.document_count) }),
    },
    trashedAtMillis: BigInt(Number(row.at_millis)),
    originalProjectId: optionalString(row.project_id),
    originalProjectName: optionalString(row.project_name),
    originalPath: row.path_json === null ? [] : JSON.parse(storedString(row.path_json)),
  };
}

function batchById(db: SqliteConnection, actorId: string, batchId: string) {
  return db.prepare(batchWithOrigin + ' WHERE b.actor_id=? AND b.batch_id=?').get(actorId, batchId);
}

function recordBatch(
  db: SqliteConnection,
  actor: string,
  batch: DeletedCatalogFolder,
  signature: string,
) {
  db.prepare(
    `INSERT INTO catalog_folder_batches(
      actor_id,batch_id,signature,folder_id,project_id,parent_folder_id,name,
      recursive,folder_count,board_count,html_count,workbook_count,document_count,at_millis
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    actor,
    batch.batchId,
    signature,
    batch.folder.folderId,
    batch.originalProjectId ?? null,
    batch.parentFolderId ?? null,
    batch.folder.name,
    Number(batch.recursive),
    batch.counts.folders,
    batch.counts.boards,
    batch.counts.htmlPages,
    batch.counts.workbooks,
    batch.counts.documents ?? 0,
    batch.trashedAtMillis,
  );
  const sameNameSiblings = db
    .prepare(`SELECT folder_id FROM catalog_folders
      WHERE actor_id=? AND parent_folder_id IS ? AND folder_id<>? AND name=?`)
    .all(actor, batch.parentFolderId ?? null, batch.folder.folderId, batch.folder.name)
    .map((row) => storedString(row.folder_id));
  db.prepare(
    `INSERT INTO catalog_folder_batch_origins
      (actor_id,batch_id,project_name,path_json,same_name_siblings_json) VALUES(?,?,?,?,?)`,
  ).run(
    actor,
    batch.batchId,
    batch.originalProjectName ?? null,
    JSON.stringify(batch.originalPath),
    JSON.stringify(sameNameSiblings),
  );
}

function validateCommand(id: string) {
  if (!id.trim() || id.length > 256) {
    throw new CatalogLibraryError(400, '操作标识无效。');
  }
}

function moveWork(
  db: SqliteConnection,
  actor: string,
  kind: FolderWorkKind,
  id: string,
  parent: string | undefined,
  now: number,
  changeDocument: Record<Exclude<FolderWorkKind, 'board'>, ChangeFolderDocument>,
) {
  if (kind === 'board') {
    placeBoard(db, actor, id, parent);
  } else if (
    !changeDocument[kind](db, actor, id, { kind: 'move', folderId: parent }, BigInt(now))
  ) {
    movedMember();
  }
}

function changeState(
  db: SqliteConnection,
  actor: string,
  kind: FolderWorkKind,
  id: string,
  trash: boolean,
  now: number,
  board: BoardLifecycle,
  changeDocument: Record<Exclude<FolderWorkKind, 'board'>, ChangeFolderDocument>,
) {
  const action = trash ? 'trash' : 'restore';
  if (kind === 'board') {
    board(db, actor, id, action, now);
  } else if (!changeDocument[kind](db, actor, id, { kind: action }, BigInt(now))) {
    movedMember();
  }
}

function currentPlacement(db: SqliteConnection, actor: string, kind: FolderWorkKind, id: string) {
  if (kind === 'document') {
    return db
      .prepare('SELECT folder_id FROM documents WHERE owner_actor_id=? AND document_id=?')
      .get(actor, id);
  }
  if (kind === 'workbook') {
    return db
      .prepare('SELECT folder_id FROM workbooks WHERE owner_actor_id=? AND workbook_id=?')
      .get(actor, id);
  }

  return kind === 'board'
    ? db
        .prepare(
          `SELECT p.folder_id FROM boards b LEFT JOIN catalog_board_placements p ON b.board_id=p.board_id AND p.actor_id=? WHERE b.board_id=?`,
        )
        .get(actor, id)
    : db
        .prepare('SELECT folder_id FROM html_pages WHERE owner_actor_id=? AND page_id=?')
        .get(actor, id);
}

function changeParent(db: SqliteConnection, actor: string, folder: string, parent?: string) {
  db.prepare('UPDATE catalog_folders SET parent_folder_id=? WHERE actor_id=? AND folder_id=?').run(
    parent ?? null,
    actor,
    folder,
  );
}

function movedMember(): never {
  throw new CatalogLibraryError(409, '原成员已被移动或删除，无法撤销这次整理。');
}

function restoreLiftedFolders(db: SqliteConnection, actor: string, batch: DeletedCatalogFolder) {
  const lifted = db
    .prepare(`SELECT f.folder_id, CASE WHEN d.batch_id IS NULL THEN $parent ELSE d.folder_id END AS destination
      FROM catalog_folder_batch_folders f LEFT JOIN catalog_folder_lift_destinations d
        ON d.actor_id=f.actor_id AND d.batch_id=f.batch_id AND d.kind='folder' AND d.member_id=f.folder_id
      WHERE f.actor_id=$actor AND f.batch_id=$batch AND f.hidden=0`)
    .all({ $actor: actor, $batch: batch.batchId, $parent: batch.parentFolderId ?? null });

  for (const item of lifted) {
    const id = storedString(item.folder_id);
    const current = readFolder(db, actor, id);
    if (!current || current.parentFolderId !== optionalString(item.destination)) {
      movedMember();
    }
    changeParent(db, actor, id, batch.folder.folderId);
  }
}

export function createFolderLifecycleRepository(
  database: SqliteDatabase,
  fingerprint: (value: string) => string,
  board: BoardLifecycle,
  changeDocument: Record<Exclude<FolderWorkKind, 'board'>, ChangeFolderDocument>,
  purgeWork: PurgeFolderWork,
  readers: Record<Exclude<FolderWorkKind, 'board'>, ReadTrashedFolderDocuments>,
  onChanged?: () => void,
): FolderLifecycleRepository {
  return {
    previewFolderDelete: (actor, folderId) =>
      database.read((db) => folderImpact(db, actor, folderId, fingerprint).preview),
    previewFolderPurge: (actor, batchId) =>
      database.read((db) => folderPurgeImpact(db, actor, batchId, fingerprint, readers).preview),
    purgeFolder(actor, command) {
      validateCommand(command.commandId);
      const { result, changed } = database.write((db) =>
        purgeFolderBatch(db, actor, command, fingerprint, purgeWork, readers),
      );

      if (changed) {
        onChanged?.();
      }
      return result;
    },
    deleteFolder(actor, command, now) {
      validateCommand(command.commandId);
      const { recursive } = command;
      const signature = JSON.stringify([command.folderId, recursive, command.expectedVersion]);
      let changed = false;
      const result = database.write((db) => {
        const prior = batchById(db, actor, command.commandId);
        if (prior) {
          if (prior.signature !== signature) {
            differentFolderCommand();
          }
          return readBatch(prior);
        }

        const purged = replayPurgedFolderDelete(
          db,
          actor,
          command.commandId,
          fingerprint(signature),
        );

        if (purged) {
          return purged;
        }

        if (
          db
            .prepare('SELECT 1 FROM catalog_folder_batches WHERE actor_id=? AND restore_command=?')
            .get(actor, command.commandId)
        ) {
          differentFolderCommand();
        }
        const { preview, works, dirs, children, directWorks, path, project } = folderImpact(
          db,
          actor,
          command.folderId,
          fingerprint,
        );

        if (preview.version !== command.expectedVersion) {
          throw new CatalogLibraryError(409, '文件夹内容已变更，请重新预览。');
        }
        if (!recursive && preview.conflicts.length) {
          throw new CatalogLibraryError(409, '上一级已有同名子文件夹，请先重命名。');
        }
        if (recursive && works.some((w) => !w.owned)) {
          throw new CatalogLibraryError(403, '文件夹包含无权回收的作品。');
        }

        const batchId = command.commandId;
        const batch: DeletedCatalogFolder = {
          batchId,
          folder: preview.folder,
          parentFolderId: preview.parentFolderId,
          recursive,
          counts: recursive ? preview.recursive : preview.direct,
          trashedAtMillis: BigInt(now),
          originalProjectId: project?.projectId,
          originalProjectName: project?.name,
          originalPath: path,
        };
        recordBatch(db, actor, batch, signature);
        const rememberFolder = db.prepare(
          'INSERT INTO catalog_folder_batch_folders(actor_id,batch_id,folder_id,hidden) VALUES(?,?,?,?)',
        );

        if (recursive) {
          for (const dir of dirs) {
            rememberFolder.run(actor, batchId, dir.id, 1);
          }
        } else {
          rememberFolder.run(actor, batchId, command.folderId, 1);
          for (const child of children) {
            rememberFolder.run(actor, batchId, child.id, 0);
            changeParent(db, actor, child.id, preview.parentFolderId);
          }
        }
        const rememberWork = db.prepare(
          'INSERT INTO catalog_folder_batch_works(actor_id,batch_id,kind,work_id,inherited) VALUES(?,?,?,?,?)',
        );
        const rememberWorkOrigin = db.prepare(
          'INSERT INTO catalog_folder_batch_work_origins(actor_id,batch_id,kind,work_id,folder_id) VALUES(?,?,?,?,?)',
        );

        for (const work of recursive ? works : directWorks) {
          rememberWork.run(actor, batchId, work.kind, work.id, Number(recursive));
          if (recursive) {
            rememberWorkOrigin.run(actor, batchId, work.kind, work.id, work.folderId);
            changeState(db, actor, work.kind, work.id, true, now, board, changeDocument);
          } else {
            moveWork(db, actor, work.kind, work.id, preview.parentFolderId, now, changeDocument);
          }
        }
        changed = true;
        return batch;
      });

      if (changed) {
        onChanged?.();
      }
      return result;
    },
    restoreFolder(actor, command, now) {
      validateCommand(command.commandId);
      let changed = false;
      const folder = database.write((db) => {
        const row = batchById(db, actor, command.batchId);
        if (!row) {
          throw new CatalogLibraryError(404, '找不到这次文件夹删除记录。');
        }

        const batch = readBatch(row);
        if (row.restore_command === command.commandId) {
          return batch.folder;
        }
        if (row.restore_command !== null) {
          throw new CatalogLibraryError(409, '该文件夹已恢复。');
        }

        if (
          purgedFolderCommandUsed(db, actor, command.commandId) ||
          db
            .prepare(
              'SELECT 1 FROM catalog_folder_batches WHERE actor_id=? AND (batch_id=? OR restore_command=?)',
            )
            .get(actor, command.commandId, command.commandId)
        ) {
          differentFolderCommand();
        }
        const parent = folderAfterPurge(db, actor, batch.parentFolderId);
        if (parent && !readFolder(db, actor, parent)) {
          throw new CatalogLibraryError(409, '请先恢复原父文件夹。');
        }
        if (
          db
            .prepare(
              `SELECT 1 FROM catalog_active_folders f
              WHERE f.actor_id=$actor AND f.parent_folder_id IS $parent AND f.name=$name
                AND NOT EXISTS (SELECT 1 FROM json_each($allowed) WHERE value=f.folder_id)
                AND NOT EXISTS (
                  SELECT 1 FROM catalog_folder_batch_folders member
                  WHERE member.actor_id=f.actor_id AND member.batch_id=$batch
                    AND member.folder_id=f.folder_id AND member.hidden=0
                )`,
            )
            .get({
              $actor: actor,
              $parent: parent ?? null,
              $name: batch.folder.name,
              $allowed:
                parent === batch.parentFolderId
                  ? (optionalString(row.same_name_siblings_json) ?? '[]')
                  : '[]',
              $batch: batch.batchId,
            })
        ) {
          throw new CatalogLibraryError(409, '原位置已有同名文件夹，请先重命名。');
        }

        const works = db
          .prepare(`SELECT w.kind,w.work_id,CASE WHEN d.batch_id IS NULL THEN $parent ELSE d.folder_id END AS destination
            FROM catalog_folder_batch_works w LEFT JOIN catalog_folder_lift_destinations d
              ON d.actor_id=w.actor_id AND d.batch_id=w.batch_id AND d.kind=w.kind AND d.member_id=w.work_id
            WHERE w.actor_id=$actor AND w.batch_id=$batch`)
          .all({ $actor: actor, $batch: batch.batchId, $parent: batch.parentFolderId ?? null });

        for (const work of works) {
          const kind = folderWorkKind(work.kind);
          const id = storedString(work.work_id);

          if (batch.recursive) {
            changeState(db, actor, kind, id, false, now, board, changeDocument);
          } else {
            const current = currentPlacement(db, actor, kind, id);
            if (!current || current.folder_id !== work.destination) {
              movedMember();
            }
            moveWork(db, actor, kind, id, batch.folder.folderId, now, changeDocument);
          }
        }
        if (!batch.recursive) {
          restoreLiftedFolders(db, actor, batch);
        }
        if (batch.parentFolderId && parent !== batch.parentFolderId) {
          changeParent(db, actor, batch.folder.folderId, parent);
          rememberRestoredLiftDestination(
            db,
            actor,
            'folder',
            batch.folder.folderId,
            batch.parentFolderId,
            parent,
          );
        }
        db.prepare('DELETE FROM catalog_folder_batch_works WHERE actor_id=? AND batch_id=?').run(
          actor,
          batch.batchId,
        );
        db.prepare('DELETE FROM catalog_folder_batch_folders WHERE actor_id=? AND batch_id=?').run(
          actor,
          batch.batchId,
        );
        db.prepare(
          'DELETE FROM catalog_folder_lift_destinations WHERE actor_id=? AND batch_id=?',
        ).run(actor, batch.batchId);
        db.prepare(
          'UPDATE catalog_folder_batches SET restore_command=? WHERE actor_id=? AND batch_id=?',
        ).run(command.commandId, actor, batch.batchId);
        changed = true;
        return batch.folder;
      });

      if (changed) {
        onChanged?.();
      }
      return folder;
    },
    listDeletedFolders(actor, { projectId, pageSize, offset = 0 }, position) {
      return database.read((db) => {
        const projectFilter = projectId === undefined ? '' : ' AND b.project_id=$project';
        const continuation = position
          ? ' AND (b.at_millis < $at OR (b.at_millis = $at AND b.batch_id > $batch))'
          : '';
        const rows = db
          .prepare(
            batchWithOrigin +
              ' WHERE b.actor_id=$actor AND b.restore_command IS NULL' +
              projectFilter +
              continuation +
              ' ORDER BY b.at_millis DESC,b.batch_id LIMIT $limit OFFSET $offset',
          )
          .all({
            $actor: actor,
            $limit: pageSize + 1,
            $offset: offset,
            ...(projectId !== undefined && { $project: projectId }),
            ...(position && { $at: position.trashedAtMillis, $batch: position.batchId }),
          });
        const batches = rows.slice(0, pageSize).map(readBatch);
        const hasMore = rows.length > pageSize;
        const last = hasMore ? batches.at(-1) : undefined;

        return {
          batches,
          nextOffset: hasMore && !position ? offset + pageSize : undefined,
          nextPosition: last && { batchId: last.batchId, trashedAtMillis: last.trashedAtMillis },
        };
      });
    },
  };
}
