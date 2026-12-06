import type { SqliteConnection } from '../../platform/index.js';

export function folderAfterPurge(db: SqliteConnection, actorId: string, folderId?: string) {
  if (folderId === undefined) {
    return undefined;
  }

  const row = db
    .prepare(`WITH RECURSIVE ancestry(folder_id) AS (
      VALUES($folder)
      UNION ALL
      SELECT f.parent_folder_id FROM ancestry a
      JOIN catalog_purged_folders p ON p.actor_id=$actor AND p.folder_id=a.folder_id
      JOIN catalog_folders f ON f.actor_id=p.actor_id AND f.folder_id=p.folder_id
    ) SELECT a.folder_id FROM ancestry a WHERE NOT EXISTS (
      SELECT 1 FROM catalog_purged_folders p WHERE p.actor_id=$actor AND p.folder_id=a.folder_id
    )`)
    .get({ $actor: actorId, $folder: folderId });

  return typeof row?.folder_id === 'string' ? row.folder_id : undefined;
}
