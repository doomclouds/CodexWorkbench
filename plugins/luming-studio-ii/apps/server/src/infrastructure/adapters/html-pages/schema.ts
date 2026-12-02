export const htmlPageSchema = `
  CREATE TABLE IF NOT EXISTS html_pages (
    page_id TEXT PRIMARY KEY NOT NULL,
    owner_actor_id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated_at_millis INTEGER NOT NULL,
    pinned INTEGER NOT NULL CHECK (pinned IN (0, 1)),
    entry_version INTEGER NOT NULL CHECK (entry_version >= 0),
    trashed_at_millis INTEGER,
    folder_id TEXT,
    head_revision INTEGER NOT NULL CHECK (head_revision >= 0),
    FOREIGN KEY (owner_actor_id, folder_id) REFERENCES catalog_folders (actor_id, folder_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS html_pages_by_owner
    ON html_pages (owner_actor_id, trashed_at_millis, folder_id, pinned, updated_at_millis);

  CREATE TABLE IF NOT EXISTS html_page_revisions (
    page_id TEXT NOT NULL REFERENCES html_pages (page_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    updated_at_millis INTEGER NOT NULL,
    source TEXT NOT NULL,
    PRIMARY KEY (page_id, revision)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS html_page_command_receipts (
    owner_actor_id TEXT NOT NULL,
    command_id TEXT NOT NULL,
    request_fingerprint TEXT NOT NULL,
    page_id TEXT NOT NULL,
    entry_snapshot TEXT,
    body_revision INTEGER,
    PRIMARY KEY (owner_actor_id, command_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS html_page_receipts_by_page
    ON html_page_command_receipts (owner_actor_id, page_id);
`;
