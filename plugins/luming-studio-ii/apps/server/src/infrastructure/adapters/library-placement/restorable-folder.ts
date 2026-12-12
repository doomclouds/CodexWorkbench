import type { CatalogWorkKind } from '../../../modules/catalog/domain/index.js';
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

export type FolderChange =
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' };

export type RememberRestoredFolder = (
  db: SqliteConnection,
  actorId: string,
  workId: string,
  originalFolder: string,
  destination: string | undefined,
) => void;

export function folderExists(db: SqliteConnection, actorId: string, folderId?: string) {
  return (
    folderId === undefined ||
    db
      .prepare('SELECT 1 FROM catalog_active_folders WHERE actor_id=? AND folder_id=?')
      .get(actorId, folderId) !== undefined
  );
}

export function inheritedTrash(
  db: SqliteConnection,
  actorId: string,
  kind: CatalogWorkKind,
  workId: string,
) {
  return (
    db
      .prepare(`SELECT 1 FROM catalog_folder_batch_works
      WHERE actor_id=? AND kind=? AND work_id=? AND inherited=1`)
      .get(actorId, kind, workId) !== undefined
  );
}

type EntryChangeKind = FolderChange['kind'] | 'title' | 'pinned' | 'purge';

export function allowsEntryChange(kind: EntryChangeKind, trashed: boolean) {
  return trashed === (kind === 'restore' || kind === 'purge');
}

export function trashTimestamp(kind: EntryChangeKind, previous: bigint | null, at: bigint) {
  if (kind === 'trash') {
    return at;
  }

  return kind === 'restore' ? null : previous;
}
