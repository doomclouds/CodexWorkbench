import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type {
  FolderContentCounts,
  FolderDeletePreview,
} from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readFolder, readFolderPath } from './folder-storage.js';

const workKinds = ['board', 'htmlPage', 'workbook', 'document'] as const;

export type FolderWorkKind = (typeof workKinds)[number];

export function folderWorkKind(value: unknown): FolderWorkKind {
  const kind = workKinds.find((candidate) => candidate === value);
  if (!kind) {
    throw new TypeError('Invalid work kind in folder.');
  }

  return kind;
}

export function storedString(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Invalid stored folder identifier.');
  }

  return value;
}

export function optionalString(value: unknown): string | undefined {
  return value === null ? undefined : storedString(value);
}

const tree = `WITH RECURSIVE tree(folder_id,parent_folder_id,name) AS (
  SELECT folder_id,parent_folder_id,name FROM catalog_active_folders WHERE actor_id=$actor AND folder_id=$folder
  UNION ALL
  SELECT f.folder_id,f.parent_folder_id,f.name FROM catalog_active_folders f
  JOIN tree ON f.parent_folder_id=tree.folder_id WHERE f.actor_id=$actor
)`;

export function readFolderCounts(row: SqliteRow): FolderContentCounts {
  return {
    folders: Number(row.folder_count),
    boards: Number(row.board_count),
    htmlPages: Number(row.html_count),
    workbooks: Number(row.workbook_count),
    ...(Number(row.document_count) > 0 && { documents: Number(row.document_count) }),
  };
}

export function countFolderContents(
  folderCount: number,
  works: readonly { readonly kind: FolderWorkKind }[],
): FolderContentCounts {
  const documents = works.filter((work) => work.kind === 'document').length;
  return {
    ...(documents > 0 && { documents }),
    folders: folderCount,
    boards: works.filter((w) => w.kind === 'board').length,
    htmlPages: works.filter((w) => w.kind === 'htmlPage').length,
    workbooks: works.filter((w) => w.kind === 'workbook').length,
  };
}

export function folderImpact(
  connection: SqliteConnection,
  actorId: string,
  folderId: string,
  fingerprint: (value: string) => string,
) {
  const folder = readFolder(connection, actorId, folderId);
  if (!folder) {
    throw new CatalogLibraryError(404, '文件夹不存在或已移除。');
  }

  const path = readFolderPath(connection, actorId, folderId);
  const project = path[0]?.projectId ? path[0] : undefined;
  const projectId = project?.projectId;
  if (projectId === folderId) {
    throw new CatalogLibraryError(403, '不能删除项目。');
  }

  const args = { $actor: actorId, $folder: folderId };
  const dirs = connection
    .prepare(tree + ' SELECT * FROM tree ORDER BY folder_id')
    .all(args)
    .map((row) => ({
      id: storedString(row.folder_id),
      parent: optionalString(row.parent_folder_id),
      name: storedString(row.name),
    }));
  const rows = connection
    .prepare(
      tree +
        `
    SELECT 'board' AS kind,p.board_id AS work_id,p.folder_id,
      l.owner_actor_id IS p.actor_id AS owned
    FROM catalog_board_placements p JOIN tree USING(folder_id)
    LEFT JOIN board_lifecycle l ON l.board_id=p.board_id
    WHERE p.actor_id=$actor AND l.trashed_at_millis IS NULL
    UNION ALL
    SELECT 'htmlPage',p.page_id,p.folder_id,1
    FROM html_pages p JOIN tree USING(folder_id)
    WHERE p.owner_actor_id=$actor AND p.trashed_at_millis IS NULL
    UNION ALL
    SELECT 'workbook',w.workbook_id,w.folder_id,1
    FROM workbooks w JOIN tree USING(folder_id)
    WHERE w.owner_actor_id=$actor AND w.trashed_at_millis IS NULL
    UNION ALL
    SELECT 'document',d.document_id,d.folder_id,1
    FROM documents d JOIN tree USING(folder_id)
    WHERE d.owner_actor_id=$actor AND d.trashed_at_millis IS NULL
    ORDER BY kind,work_id`,
    )
    .all(args);
  const works = rows.map((row) => ({
    kind: folderWorkKind(row.kind),
    id: storedString(row.work_id),
    folderId: storedString(row.folder_id),
    owned: row.owned === 1,
  }));
  const children = dirs.filter((d) => d.parent === folderId);
  const directWorks = works.filter((w) => w.folderId === folderId);
  const targets = connection
    .prepare(`SELECT name FROM catalog_active_folders
    WHERE actor_id=? AND parent_folder_id IS ? AND folder_id<>?`)
    .all(actorId, folder.parentFolderId ?? null, folderId);
  const siblingNames = new Set(targets.map((row) => storedString(row.name)));
  const conflicts = [
    ...new Set(children.filter((d) => siblingNames.has(d.name)).map((d) => d.name)),
  ];
  const preview: FolderDeletePreview = {
    folder: { folderId, name: folder.name },
    parentFolderId: folder.parentFolderId,
    direct: countFolderContents(children.length, directWorks),
    recursive: countFolderContents(dirs.length - 1, works),
    conflicts,
    version: fingerprint(JSON.stringify([dirs, works, conflicts])),
  };

  return { preview, dirs, works, children, directWorks, path, project };
}
