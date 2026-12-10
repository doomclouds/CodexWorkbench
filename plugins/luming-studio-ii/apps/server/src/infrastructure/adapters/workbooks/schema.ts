export const workbookSchema = `
  CREATE TABLE IF NOT EXISTS workbooks (
    workbook_id TEXT PRIMARY KEY NOT NULL,
    owner_actor_id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated_at_millis INTEGER NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    entry_version INTEGER NOT NULL DEFAULT 0 CHECK (entry_version >= 0),
    trashed_at_millis INTEGER,
    folder_id TEXT,
    head_revision INTEGER NOT NULL DEFAULT 0 CHECK (head_revision >= 0),
    FOREIGN KEY (owner_actor_id, folder_id) REFERENCES catalog_folders (actor_id, folder_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS workbooks_by_owner
    ON workbooks (owner_actor_id, trashed_at_millis, folder_id, pinned, updated_at_millis);

  CREATE TABLE IF NOT EXISTS workbook_revisions (
    workbook_id TEXT NOT NULL REFERENCES workbooks (workbook_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    content TEXT NOT NULL,
    PRIMARY KEY (workbook_id, revision)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS workbook_commands (
    owner_actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    workbook_id TEXT NOT NULL,
    revision INTEGER,
    entry_json TEXT,
    PRIMARY KEY (owner_actor_id, command_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS workbook_commands_by_id
    ON workbook_commands (owner_actor_id, workbook_id);
`;
