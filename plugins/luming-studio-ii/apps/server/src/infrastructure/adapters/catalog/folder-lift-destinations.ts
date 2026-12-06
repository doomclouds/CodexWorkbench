import type { SqliteConnection } from '../../platform/index.js';
import type { FolderWorkKind } from './folder-impact.js';

export function rememberRestoredLiftDestination(
  db: SqliteConnection,
  actor: string,
  kind: FolderWorkKind | 'folder',
  memberId: string,
  original: string,
  destination: string | undefined,
): void {
  db.prepare(
    `WITH lifts AS (
      SELECT batch_id FROM catalog_folder_batch_folders
      WHERE actor_id=$actor AND $kind='folder' AND folder_id=$member AND hidden=0
      UNION ALL
      SELECT batch_id FROM catalog_folder_batch_works
      WHERE actor_id=$actor AND kind=$kind AND work_id=$member AND inherited=0
    )
    INSERT INTO catalog_folder_lift_destinations (actor_id,batch_id,kind,member_id,folder_id)
    SELECT $actor,l.batch_id,$kind,$member,$destination FROM lifts l
    JOIN catalog_folder_batches b ON b.actor_id=$actor AND b.batch_id=l.batch_id
    LEFT JOIN catalog_folder_lift_destinations d
      ON d.actor_id=$actor AND d.batch_id=l.batch_id AND d.kind=$kind AND d.member_id=$member
    WHERE (CASE WHEN d.batch_id IS NULL THEN b.parent_folder_id ELSE d.folder_id END)=$original
    ON CONFLICT (actor_id,batch_id,kind,member_id) DO UPDATE SET folder_id=excluded.folder_id`,
  ).run({
    $actor: actor,
    $kind: kind,
    $member: memberId,
    $original: original,
    $destination: destination ?? null,
  });
}
