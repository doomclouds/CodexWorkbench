import type { SqliteConnection } from '../../platform/index.js';
import { libraryPlacementSchema } from '../library-placement/index.js';
import { folderLifecycleSchema } from './folder-lifecycle-schema.js';

const folderTimestamp = 'updated_at_millis INTEGER CHECK (updated_at_millis >= 0)';

export const catalogSchema = `
  CREATE TABLE IF NOT EXISTS workbench_preferences (
    actor_id TEXT PRIMARY KEY,
    layout TEXT CHECK (layout IN ('grid', 'list')),
    theme TEXT CHECK (theme IN ('light', 'dark')),
    pinned_only INTEGER CHECK (pinned_only IN (0, 1))
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_entries (
    board_id TEXT PRIMARY KEY REFERENCES boards (board_id) ON DELETE CASCADE,
    updated_at_millis INTEGER NOT NULL CHECK (updated_at_millis >= 0),
    pinned INTEGER NOT NULL CHECK (pinned IN (0, 1)),
    entry_version INTEGER NOT NULL CHECK (entry_version >= 0)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_folders (
    actor_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    parent_folder_id TEXT CHECK (parent_folder_id <> folder_id),
    name TEXT NOT NULL,
    ${folderTimestamp},
    PRIMARY KEY (actor_id, folder_id),
    FOREIGN KEY (actor_id, parent_folder_id) REFERENCES catalog_folders (actor_id, folder_id)
  ) STRICT;

  ${folderLifecycleSchema}
  CREATE INDEX IF NOT EXISTS catalog_folders_by_parent
    ON catalog_folders (actor_id, parent_folder_id);

  CREATE TABLE IF NOT EXISTS catalog_board_placements (
    actor_id TEXT NOT NULL,
    board_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    PRIMARY KEY (actor_id, board_id),
    FOREIGN KEY (actor_id, folder_id) REFERENCES catalog_folders (actor_id, folder_id),
    FOREIGN KEY (board_id, actor_id) REFERENCES board_members (board_id, actor_id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS catalog_placements_by_folder
    ON catalog_board_placements (actor_id, folder_id, board_id);

  CREATE TABLE IF NOT EXISTS catalog_create_receipts (
    actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    board_id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated_at_millis INTEGER NOT NULL CHECK (updated_at_millis >= 0),
    pinned INTEGER NOT NULL CHECK (pinned IN (0, 1)),
    entry_version INTEGER NOT NULL CHECK (entry_version >= 0),
    PRIMARY KEY (actor_id, command_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_create_folders (
    actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    PRIMARY KEY (actor_id, command_id),
    FOREIGN KEY (actor_id, command_id)
      REFERENCES catalog_create_receipts (actor_id, command_id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_management_receipts (
    actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    signature TEXT NOT NULL,
    receipt_json TEXT NOT NULL CHECK (json_valid(receipt_json)),
    PRIMARY KEY (actor_id, command_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_duplicate_sources (
    actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    source_board_id TEXT NOT NULL,
    PRIMARY KEY (actor_id, command_id),
    FOREIGN KEY (actor_id, command_id)
      REFERENCES catalog_create_receipts (actor_id, command_id) ON DELETE CASCADE
  ) STRICT;

  ${libraryPlacementSchema}

  CREATE INDEX IF NOT EXISTS catalog_members_by_actor
    ON board_members (actor_id, board_id);

  DROP TRIGGER IF EXISTS catalog_record_created_owner;
  DROP TRIGGER IF EXISTS catalog_record_imported_owner;

  CREATE TRIGGER IF NOT EXISTS catalog_track_board_edit
  AFTER UPDATE OF revision ON boards
  WHEN NEW.revision > OLD.revision
  BEGIN
    INSERT INTO catalog_entries (board_id, updated_at_millis, pinned, entry_version)
    VALUES (NEW.board_id, CAST(ROUND(unixepoch('subsec') * 1000) AS INTEGER), 0, 0)
    ON CONFLICT (board_id) DO UPDATE SET updated_at_millis =
      MAX(catalog_entries.updated_at_millis, excluded.updated_at_millis);
  END;

  WITH provenance AS (
    SELECT board_id, actor_id FROM catalog_create_receipts
    UNION
    SELECT board_id, actor_id FROM archive_import_receipts WHERE board_id IS NOT NULL
  ), confirmed_owner AS (
    SELECT board_id, MIN(actor_id) AS actor_id
    FROM provenance
    GROUP BY board_id
    HAVING COUNT(*) = 1
  )
  INSERT INTO board_lifecycle (board_id, owner_actor_id)
  SELECT owner.board_id, owner.actor_id
  FROM confirmed_owner AS owner
  JOIN board_members AS member ON member.board_id = owner.board_id AND member.actor_id = owner.actor_id
  WHERE NOT EXISTS (SELECT 1 FROM board_lifecycle AS lifecycle WHERE lifecycle.board_id = owner.board_id);
`;

export function migrateFolderTimestamps(db: SqliteConnection): void {
  const columns = db.prepare('PRAGMA table_info(catalog_folders)').all();
  if (!columns.some((column) => column.name === 'updated_at_millis')) {
    db.exec(`ALTER TABLE catalog_folders ADD COLUMN ${folderTimestamp}`);
  }

  const stamp = `
    UPDATE catalog_folders SET updated_at_millis = CAST(ROUND(unixepoch('subsec') * 1000) AS INTEGER)
    WHERE actor_id = NEW.actor_id AND folder_id = NEW.folder_id;
  `;
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS catalog_track_folder_create
    AFTER INSERT ON catalog_folders WHEN NEW.updated_at_millis IS NULL
    BEGIN ${stamp} END;

    CREATE TRIGGER IF NOT EXISTS catalog_track_folder_edit
    AFTER UPDATE OF name, parent_folder_id ON catalog_folders
    WHEN NEW.name IS NOT OLD.name OR NEW.parent_folder_id IS NOT OLD.parent_folder_id
    BEGIN ${stamp} END;
  `);
}
