export const folderLifecycleSchema = `
  CREATE TABLE IF NOT EXISTS catalog_folder_batches (
    actor_id TEXT NOT NULL, batch_id TEXT NOT NULL, signature TEXT NOT NULL,
    folder_id TEXT NOT NULL, project_id TEXT, parent_folder_id TEXT, name TEXT NOT NULL,
    recursive INTEGER NOT NULL, folder_count INTEGER NOT NULL, board_count INTEGER NOT NULL,
    html_count INTEGER NOT NULL, at_millis INTEGER NOT NULL, restore_command TEXT,
    PRIMARY KEY (actor_id, batch_id), UNIQUE (actor_id, restore_command)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS folder_batches_actor_time
    ON catalog_folder_batches(actor_id,at_millis DESC,batch_id);

  CREATE TABLE IF NOT EXISTS catalog_folder_batch_origins (
    actor_id TEXT NOT NULL, batch_id TEXT NOT NULL, project_name TEXT,
    path_json TEXT NOT NULL CHECK (json_valid(path_json)),
    same_name_siblings_json TEXT NOT NULL CHECK (json_valid(same_name_siblings_json)),
    PRIMARY KEY (actor_id,batch_id),
    FOREIGN KEY (actor_id,batch_id) REFERENCES catalog_folder_batches(actor_id,batch_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS catalog_folder_batch_folders (
    actor_id TEXT NOT NULL, batch_id TEXT NOT NULL, folder_id TEXT NOT NULL,
    hidden INTEGER NOT NULL,
    PRIMARY KEY (actor_id,batch_id,folder_id),
    FOREIGN KEY (actor_id,batch_id) REFERENCES catalog_folder_batches(actor_id,batch_id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS hidden_catalog_folder
    ON catalog_folder_batch_folders(actor_id,folder_id) WHERE hidden=1;
  CREATE VIEW IF NOT EXISTS catalog_active_folders AS
    SELECT f.* FROM catalog_folders AS f WHERE NOT EXISTS (
      SELECT 1 FROM catalog_folder_batch_folders AS removed
      WHERE removed.actor_id=f.actor_id AND removed.folder_id=f.folder_id AND removed.hidden=1
    );

  CREATE TABLE IF NOT EXISTS catalog_folder_batch_works (
    actor_id TEXT NOT NULL, batch_id TEXT NOT NULL, kind TEXT NOT NULL, work_id TEXT NOT NULL,
    inherited INTEGER NOT NULL,
    PRIMARY KEY (actor_id,batch_id,kind,work_id),
    FOREIGN KEY (actor_id,batch_id) REFERENCES catalog_folder_batches(actor_id,batch_id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS inherited_catalog_work
    ON catalog_folder_batch_works(actor_id,kind,work_id) WHERE inherited=1;
`;
