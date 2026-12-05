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

  CREATE TABLE IF NOT EXISTS html_page_starters (
    page_id TEXT PRIMARY KEY REFERENCES html_pages(page_id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE IF NOT EXISTS html_page_notes (
    note_id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created INTEGER NOT NULL,
    details TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(page_id, revision) REFERENCES html_page_revisions(page_id, revision) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS html_notes_by_page ON html_page_notes(page_id);
  CREATE INDEX IF NOT EXISTS html_notes_by_creation ON html_page_notes(page_id,created,note_id);
  CREATE TABLE IF NOT EXISTS html_note_receipts (
    actor TEXT NOT NULL, command_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
    note_id TEXT NOT NULL REFERENCES html_page_notes(note_id) ON DELETE CASCADE,
    PRIMARY KEY(actor, command_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS html_deleted_note_receipts (
    actor TEXT NOT NULL, command_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
    page_id TEXT NOT NULL REFERENCES html_pages(page_id) ON DELETE CASCADE,
    deleted_note_id TEXT,
    PRIMARY KEY(actor, command_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS html_page_receipts_by_page
    ON html_page_command_receipts (owner_actor_id, page_id);
`;
