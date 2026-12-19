import type { DatabaseSync } from 'node:sqlite';

export const schemaVersion = 1;
export const builtInProviderId = 'deepseek-harness';

export function readSchemaVersion(database: DatabaseSync): number {
  const version = database.prepare('PRAGMA user_version').get()?.user_version;
  if (version !== 0 && version !== schemaVersion) {
    throw new Error('Unsupported Teams database schema version: ' + String(version));
  }

  return version;
}

export function migrateVersionZero(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS session_bindings (
      project_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      PRIMARY KEY (project_id, member_id),
      UNIQUE (provider_id, session_id)
    ) STRICT;

    CREATE INDEX IF NOT EXISTS session_bindings_member
      ON session_bindings (member_id);

    CREATE TABLE providers (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      settings_json TEXT NOT NULL CHECK (json_valid(settings_json)),
      revision INTEGER NOT NULL CHECK (revision >= 1),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE members (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      avatar TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      sort_order INTEGER NOT NULL,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE RESTRICT,
      model_id TEXT NOT NULL,
      reasoning_effort TEXT,
      instructions TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision >= 1),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;
  `);
  const timestamp = Date.now();
  const settings = { entryPath: null, controlTimeoutMs: 15000, promptTimeoutMs: 180000 };
  database
    .prepare(`
      INSERT INTO providers (id, kind, name, enabled, settings_json, revision, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, 1, ?, ?)
    `)
    .run(
      builtInProviderId,
      builtInProviderId,
      'DeepSeek Harness',
      JSON.stringify(settings),
      timestamp,
      timestamp,
    );
  database.exec('PRAGMA user_version = 1');
}
