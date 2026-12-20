import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type {
  FolderPurgeReceipt,
  PurgeFolderCommand,
} from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import {
  contentKinds,
  countFolderContents,
  readFolderCounts,
  optionalString,
  storedString,
  type FolderWorkKind,
} from './folder-impact.js';

interface PurgeWorkTarget {
  readonly kind: FolderWorkKind;
  readonly id: string;
  readonly entryVersion: bigint;
}

export type PurgeFolderWork = (
  db: SqliteConnection,
  actor: string,
  target: PurgeWorkTarget,
) => boolean;

export type ReadTrashedFolderDocuments = (
  db: SqliteConnection,
  actor: string,
  pageIds: readonly string[],
  trashedAtMillis: number,
) => readonly {
  readonly id: string;
  readonly folderId: string;
  readonly entryVersion: bigint;
  readonly title: string;
}[];

export function differentFolderCommand(): never {
  throw new CatalogLibraryError(409, '操作标识已被另一项请求使用。');
}

function purgedFolderCommandUsed(db: SqliteConnection, actor: string, commandId: string) {
  return db
    .prepare(
      `SELECT batch_id, delete_signature_hash FROM catalog_folder_purge_receipts
       WHERE actor_id=? AND (batch_id=? OR command_id=?)`,
    )
    .get(actor, commandId, commandId);
}

export function requireUnusedFolderCommand(db: SqliteConnection, actor: string, commandId: string) {
  if (
    purgedFolderCommandUsed(db, actor, commandId) ||
    db
      .prepare(
        'SELECT 1 FROM catalog_folder_batches WHERE actor_id=? AND (batch_id=? OR restore_command=?)',
      )
      .get(actor, commandId, commandId)
  ) {
    differentFolderCommand();
  }
}

export function replayPurgedFolderDelete(
  db: SqliteConnection,
  actor: string,
  commandId: string,
  signatureHash: string,
) {
  const purged = purgedFolderCommandUsed(db, actor, commandId);
  if (!purged) {
    return undefined;
  }
  if (purged.batch_id === commandId && purged.delete_signature_hash === null) {
    throw new CatalogLibraryError(409, '原回收请求没有可校验的签名，无法确认本次重放。');
  }

  if (purged.batch_id !== commandId || purged.delete_signature_hash !== signatureHash) {
    differentFolderCommand();
  }

  return { purgedBatchId: commandId };
}

function eligibleBoards(db: SqliteConnection, actor: string, batchId: string, trashedAt: number) {
  const select = db.prepare(`
    SELECT w.work_id, p.folder_id, e.entry_version, b.title
    FROM catalog_folder_batch_works w
    LEFT JOIN catalog_folder_batch_work_origins o USING (actor_id,batch_id,kind,work_id)
    JOIN board_lifecycle l ON l.board_id=w.work_id
    JOIN boards b ON b.board_id=l.board_id
    JOIN board_members a ON a.board_id=l.board_id AND a.actor_id=w.actor_id
    JOIN catalog_board_placements p ON p.board_id=l.board_id AND p.actor_id=w.actor_id
    JOIN catalog_entries e ON e.board_id=l.board_id
    JOIN catalog_folder_batch_folders f ON f.actor_id=w.actor_id AND f.batch_id=w.batch_id
      AND f.folder_id=p.folder_id AND f.hidden=1
    WHERE w.actor_id=$actor AND w.batch_id=$batch AND w.kind='board' AND w.inherited=1
      AND l.owner_actor_id=$actor AND l.trashed_at_millis=$at
      AND (o.folder_id IS NULL OR p.folder_id=o.folder_id)
    ORDER BY w.work_id
  `);
  select.setReadBigInts(true);
  return select.all({ $actor: actor, $batch: batchId, $at: trashedAt }).map((row) => {
    const entryVersion = row.entry_version;
    if (typeof entryVersion !== 'bigint') {
      throw new TypeError('Invalid stored entry version in folder batch.');
    }

    return {
      id: storedString(row.work_id),
      kind: 'board' as const,
      folderId: storedString(row.folder_id),
      title: storedString(row.title),
      entryVersion,
    };
  });
}

type TrashReaders = Record<Exclude<FolderWorkKind, 'board'>, ReadTrashedFolderDocuments>;

function eligibleDocuments(
  db: SqliteConnection,
  actor: string,
  batchId: string,
  trashedAt: number,
  folders: readonly string[],
  readers: TrashReaders,
) {
  const hidden = new Set(folders);
  const lookup = db.prepare(`SELECT w.work_id, o.folder_id FROM catalog_folder_batch_works w
      LEFT JOIN catalog_folder_batch_work_origins o USING (actor_id,batch_id,kind,work_id)
      WHERE w.actor_id=? AND w.batch_id=? AND w.kind=? AND w.inherited=1`);

  return contentKinds.flatMap((kind) => {
    const members = lookup.all(actor, batchId, kind);
    if (!members.length) {
      return [];
    }

    const origins = new Map(
      members.map((row) => [storedString(row.work_id), optionalString(row.folder_id)]),
    );
    const read = readers[kind];
    return read(db, actor, [...origins.keys()], trashedAt)
      .filter(({ id, folderId }) => {
        const origin = origins.get(id);
        return hidden.has(folderId) && (origin === undefined || origin === folderId);
      })
      .map((work) => ({ ...work, kind }));
  });
}

export function folderPurgeImpact(
  db: SqliteConnection,
  actor: string,
  batchId: string,
  fingerprint: (value: string) => string,
  readers: TrashReaders,
) {
  const batch = db
    .prepare('SELECT * FROM catalog_folder_batches WHERE actor_id=? AND batch_id=?')
    .get(actor, batchId);

  if (!batch) {
    throw new CatalogLibraryError(404, '找不到这次文件夹删除记录。');
  }
  if (batch.restore_command !== null) {
    throw new CatalogLibraryError(409, '该文件夹已恢复。');
  }

  const folders = db
    .prepare(`SELECT folder_id FROM catalog_folder_batch_folders
      WHERE actor_id=? AND batch_id=? AND hidden=1 ORDER BY folder_id`)
    .all(actor, batchId)
    .map((row) => storedString(row.folder_id));
  const at = Number(batch.at_millis);
  const works =
    batch.recursive === 1
      ? [
          ...eligibleBoards(db, actor, batchId, at),
          ...eligibleDocuments(db, actor, batchId, at, folders, readers),
        ]
      : [];
  const counts = countFolderContents(folders.filter((id) => id !== batch.folder_id).length, works);
  const version = fingerprint(
    JSON.stringify([
      'folder-purge',
      actor,
      batchId,
      batch.signature,
      batch.at_millis,
      folders,
      works.map(({ kind, id, folderId, entryVersion }) => [
        kind,
        id,
        folderId,
        entryVersion.toString(),
      ]),
    ]),
  );

  return {
    preview: { batchId, counts, version },
    works,
    rootFolderId: storedString(batch.folder_id),
    deleteSignature: storedString(batch.signature),
  };
}

export function previewFolderPurge(
  db: SqliteConnection,
  actor: string,
  batchId: string,
  fingerprint: (value: string) => string,
  readers: TrashReaders,
) {
  const { preview, works, rootFolderId } = folderPurgeImpact(
    db,
    actor,
    batchId,
    fingerprint,
    readers,
  );
  const folders = new Map(
    db
      .prepare(`SELECT f.folder_id, f.parent_folder_id, f.name
      FROM catalog_folder_batch_folders b
      JOIN catalog_folders f USING (actor_id, folder_id)
      WHERE b.actor_id=? AND b.batch_id=? AND b.hidden=1`)
      .all(actor, batchId)
      .map((row) => [storedString(row.folder_id), row]),
  );
  const paths = new Map<string, readonly string[]>([[rootFolderId, []]]);

  function path(folderId: string): readonly string[] {
    const cached = paths.get(folderId);
    if (cached) {
      return cached;
    }

    const folder = folders.get(folderId);
    if (!folder) {
      throw new CatalogLibraryError(409, '删除范围中的文件夹已变化，请重新确认。');
    }

    const parent = storedString(folder.parent_folder_id);
    const names = [...path(parent), storedString(folder.name)];
    paths.set(folderId, names);
    return names;
  }

  return {
    ...preview,
    works: works.map(({ title, kind, folderId }) => ({ title, kind, folderPath: path(folderId) })),
  };
}

function receipt(row: SqliteRow): FolderPurgeReceipt {
  return {
    batchId: storedString(row.batch_id),
    counts: readFolderCounts(row),
  };
}

function retainLiftDestinations(db: SqliteConnection, actor: string, batchId: string) {
  db.prepare(`WITH lifts AS (
      SELECT batch_id, kind, work_id AS member_id FROM catalog_folder_batch_works
      WHERE actor_id=$actor AND inherited=0
      UNION ALL
      SELECT batch_id, 'folder', folder_id FROM catalog_folder_batch_folders
      WHERE actor_id=$actor AND hidden=0
    )
    INSERT INTO catalog_folder_lift_destinations (actor_id,batch_id,kind,member_id,folder_id)
    SELECT $actor, prior.batch_id, prior.kind, prior.member_id,
      CASE WHEN destination.batch_id IS NULL THEN current_batch.parent_folder_id ELSE destination.folder_id END
    FROM lifts current
    JOIN catalog_folder_batches current_batch ON current_batch.actor_id=$actor AND current_batch.batch_id=current.batch_id
    JOIN lifts prior ON prior.kind=current.kind AND prior.member_id=current.member_id AND prior.batch_id<>current.batch_id
    JOIN catalog_folder_batches prior_batch ON prior_batch.actor_id=$actor AND prior_batch.batch_id=prior.batch_id
    LEFT JOIN catalog_folder_lift_destinations destination
      ON destination.actor_id=$actor AND destination.batch_id=current.batch_id
        AND destination.kind=current.kind AND destination.member_id=current.member_id
    LEFT JOIN catalog_folder_lift_destinations previous
      ON previous.actor_id=$actor AND previous.batch_id=prior.batch_id
        AND previous.kind=prior.kind AND previous.member_id=prior.member_id
    WHERE current.batch_id=$batch
      AND (CASE WHEN previous.batch_id IS NULL THEN prior_batch.parent_folder_id ELSE previous.folder_id END)=current_batch.folder_id
    ON CONFLICT (actor_id,batch_id,kind,member_id) DO UPDATE SET folder_id=excluded.folder_id`).run(
    { $actor: actor, $batch: batchId },
  );
}

export function removeBatchMembers(db: SqliteConnection, actor: string, batchId: string) {
  db.prepare('DELETE FROM catalog_folder_batch_works WHERE actor_id=? AND batch_id=?').run(
    actor,
    batchId,
  );
  db.prepare('DELETE FROM catalog_folder_batch_folders WHERE actor_id=? AND batch_id=?').run(
    actor,
    batchId,
  );
}

export function purgeFolderBatch(
  db: SqliteConnection,
  actor: string,
  command: PurgeFolderCommand,
  fingerprint: (value: string) => string,
  purgeWork: PurgeFolderWork,
  readers: TrashReaders,
) {
  const { batchId, commandId, expectedVersion } = command;
  const prior = db
    .prepare('SELECT * FROM catalog_folder_purge_receipts WHERE actor_id=? AND command_id=?')
    .get(actor, commandId);

  if (prior) {
    if (prior.batch_id !== batchId || prior.version !== expectedVersion) {
      differentFolderCommand();
    }
    return { result: receipt(prior), changed: false };
  }
  requireUnusedFolderCommand(db, actor, commandId);

  const { preview, works, deleteSignature } = folderPurgeImpact(
    db,
    actor,
    batchId,
    fingerprint,
    readers,
  );

  if (preview.version !== expectedVersion) {
    throw new CatalogLibraryError(409, '回收站内容已变更，请重新确认。');
  }

  for (const work of works) {
    if (!purgeWork(db, actor, work)) {
      throw new CatalogLibraryError(409, '回收站内容已变更，请重新确认。');
    }
  }

  retainLiftDestinations(db, actor, batchId);
  const hiddenFolders = `SELECT folder_id FROM catalog_folder_batch_folders
    WHERE actor_id=? AND batch_id=? AND hidden=1`;
  db.prepare(`INSERT INTO catalog_purged_folders SELECT ?, folder_id FROM (${hiddenFolders})`).run(
    actor,
    actor,
    batchId,
  );
  db.prepare(
    `UPDATE catalog_folders SET name='' WHERE actor_id=? AND folder_id IN (${hiddenFolders})`,
  ).run(actor, actor, batchId);
  removeBatchMembers(db, actor, batchId);
  db.prepare('DELETE FROM catalog_folder_batch_origins WHERE actor_id=? AND batch_id=?').run(
    actor,
    batchId,
  );
  db.prepare('DELETE FROM catalog_folder_batches WHERE actor_id=? AND batch_id=?').run(
    actor,
    batchId,
  );

  const { counts } = preview;
  db.prepare(`INSERT INTO catalog_folder_purge_receipts
    (actor_id,batch_id,command_id,version,folder_count,board_count,html_count,workbook_count,document_count,delete_signature_hash)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(
    actor,
    batchId,
    commandId,
    expectedVersion,
    counts.folders,
    counts.boards,
    counts.htmlPages,
    counts.workbooks,
    counts.documents ?? 0,
    fingerprint(deleteSignature),
  );

  return { result: { batchId, counts }, changed: true };
}
