import type { SqliteConnection } from '../../platform/index.js';

export const defaultTagColor = '#64748B';
const tagColorColumn = "color TEXT NOT NULL DEFAULT '" + defaultTagColor + "'";

const workPurposesSchema = `
  CREATE TABLE IF NOT EXISTS catalog_work_purposes (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, purpose_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('board','htmlPage','workbook','document')), work_id TEXT NOT NULL,
    PRIMARY KEY(actor_id,project_id,purpose_id,kind,work_id),
    FOREIGN KEY(actor_id,project_id,purpose_id) REFERENCES catalog_purposes(actor_id,project_id,purpose_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS work_purposes_by_project_work
    ON catalog_work_purposes(actor_id,kind,work_id,project_id,purpose_id);
`;

export const libraryPlacementSchema = `
  CREATE TABLE IF NOT EXISTS catalog_projects (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, host_id TEXT NOT NULL, host_project_id TEXT NOT NULL,
    name TEXT NOT NULL, path TEXT, archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    PRIMARY KEY(actor_id,project_id), UNIQUE(actor_id,host_id,host_project_id),
    FOREIGN KEY(actor_id,project_id) REFERENCES catalog_folders(actor_id,folder_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS catalog_purposes (
    actor_id TEXT NOT NULL, project_id TEXT NOT NULL, purpose_id TEXT NOT NULL, name TEXT NOT NULL,
    retired INTEGER NOT NULL DEFAULT 0 CHECK(retired IN (0,1)), version INTEGER NOT NULL DEFAULT 1,
    ${tagColorColumn},
    PRIMARY KEY(actor_id,project_id,purpose_id), UNIQUE(actor_id,project_id,name),
    FOREIGN KEY(actor_id,project_id) REFERENCES catalog_projects(actor_id,project_id)
  ) STRICT;
  ${workPurposesSchema}
  CREATE TABLE IF NOT EXISTS catalog_purpose_receipts (
    actor_id TEXT NOT NULL, command_id TEXT NOT NULL, signature TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY(actor_id,command_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS catalog_create_placements (
    actor_id TEXT NOT NULL, command_id TEXT NOT NULL, signature TEXT NOT NULL, placement TEXT NOT NULL,
    PRIMARY KEY(actor_id,command_id),
    FOREIGN KEY(actor_id,command_id) REFERENCES catalog_create_receipts(actor_id,command_id) ON DELETE CASCADE
  ) STRICT;
`;

export function migrateLibraryPlacement(db: SqliteConnection): void {
  db.exec('DROP INDEX IF EXISTS work_purposes_by_work');
  const columns = db.prepare('PRAGMA table_info(catalog_purposes)').all();
  if (!columns.some((column) => column.name === 'color')) {
    db.exec('ALTER TABLE catalog_purposes ADD COLUMN ' + tagColorColumn);
  }
  const schema = db
    .prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='catalog_work_purposes'")
    .get()?.sql;

  if (typeof schema === 'string' && !schema.includes("'document'")) {
    db.exec(`
      ALTER TABLE catalog_work_purposes RENAME TO catalog_work_purposes_previous;
      DROP INDEX IF EXISTS work_purposes_by_project_work;
      ${workPurposesSchema}
      INSERT INTO catalog_work_purposes (actor_id, project_id, purpose_id, kind, work_id)
      SELECT actor_id, project_id, purpose_id, kind, work_id FROM catalog_work_purposes_previous;
      DROP TABLE catalog_work_purposes_previous;
    `);
  }
}
