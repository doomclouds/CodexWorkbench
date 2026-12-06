import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type { CatalogFolder, StoredCatalogFolder } from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';

export function readFolderSummary(row: SqliteRow): CatalogFolder {
  const { folder_id: folderId, name } = row;
  if (typeof folderId !== 'string' || typeof name !== 'string') {
    throw new Error('Invalid catalog folder.');
  }

  return {
    folderId,
    name,
    ...(typeof row.project_id === 'string' && { projectId: row.project_id }),
  };
}

export function readFolder(
  connection: SqliteConnection,
  actorId: string,
  folderId: string,
): StoredCatalogFolder | undefined {
  const row = connection
    .prepare(
      'SELECT folder_id, name, parent_folder_id, (SELECT project_id FROM catalog_projects WHERE actor_id=f.actor_id AND project_id=f.folder_id) AS project_id FROM catalog_active_folders f WHERE actor_id = ? AND folder_id = ?',
    )
    .get(actorId, folderId);

  if (!row) {
    return undefined;
  }

  const parent = row.parent_folder_id;
  if (parent !== null && typeof parent !== 'string') {
    throw new Error('Invalid catalog folder parent.');
  }

  return { ...readFolderSummary(row), parentFolderId: parent ?? undefined };
}

export function readFolderPath(
  connection: SqliteConnection,
  actorId: string,
  folderId: string,
): CatalogFolder[] {
  return connection
    .prepare(
      `WITH RECURSIVE path (actor_id, folder_id, parent_folder_id, name, depth) AS (
         SELECT actor_id, folder_id, parent_folder_id, name, 0
         FROM catalog_active_folders WHERE actor_id = ? AND folder_id = ?
         UNION ALL
         SELECT f.actor_id, f.folder_id, f.parent_folder_id, f.name, path.depth + 1
         FROM catalog_active_folders AS f
         JOIN path ON f.actor_id = path.actor_id AND f.folder_id = path.parent_folder_id
       )
       SELECT path.folder_id, path.name, projects.project_id FROM path
       LEFT JOIN catalog_projects AS projects
         ON projects.actor_id = path.actor_id AND projects.project_id = path.folder_id
       ORDER BY depth DESC`,
    )
    .all(actorId, folderId)
    .map(readFolderSummary);
}

export function saveFolder(
  connection: SqliteConnection,
  actorId: string,
  { folderId, parentFolderId, name }: StoredCatalogFolder,
): void {
  if (
    connection
      .prepare(
        `SELECT 1 FROM catalog_folders f WHERE f.actor_id=? AND f.folder_id=? AND NOT EXISTS (
          SELECT 1 FROM catalog_active_folders a WHERE a.actor_id=f.actor_id AND a.folder_id=f.folder_id
        )`,
      )
      .get(actorId, folderId)
  ) {
    throw new CatalogLibraryError(409, '该文件夹标识已被移除的文件夹占用。');
  }

  connection
    .prepare(
      'INSERT INTO catalog_folders (actor_id, folder_id, parent_folder_id, name) VALUES (?, ?, ?, ?)',
    )
    .run(actorId, folderId, parentFolderId ?? null, name);
}

export function renameFolder(
  connection: SqliteConnection,
  actorId: string,
  { folderId, name }: CatalogFolder,
): void {
  connection
    .prepare('UPDATE catalog_folders SET name = ? WHERE actor_id = ? AND folder_id = ?')
    .run(name, actorId, folderId);
}

export function placeBoard(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  folderId?: string,
): boolean {
  if (folderId === undefined) {
    const removed = connection
      .prepare('DELETE FROM catalog_board_placements WHERE actor_id = ? AND board_id = ?')
      .run(actorId, boardId);

    return removed.changes > 0;
  }

  const saved = connection
    .prepare(
      `INSERT INTO catalog_board_placements (actor_id, board_id, folder_id) VALUES (?, ?, ?)
      ON CONFLICT (actor_id, board_id) DO UPDATE SET folder_id = excluded.folder_id
      WHERE catalog_board_placements.folder_id <> excluded.folder_id`,
    )
    .run(actorId, boardId, folderId);

  return saved.changes > 0;
}
