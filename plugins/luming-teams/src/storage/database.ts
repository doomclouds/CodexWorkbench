import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createSchema,
  migrateSchema,
  previousSchemaVersion,
  requireCurrentSchema,
  schemaVersion,
} from './schema.ts';

export function transaction<T>(
  database: DatabaseSync,
  operation: () => T,
  mode: 'read' | 'write' = 'write',
): T {
  database.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const result = operation();
    database.exec('COMMIT');
    return result;
  } finally {
    if (database.isTransaction) {
      database.exec('ROLLBACK');
    }
  }
}

function initialize(database: DatabaseSync): void {
  const version = database.prepare('PRAGMA user_version');
  if (version.get()?.user_version === schemaVersion) {
    requireCurrentSchema(database);
    return;
  }

  transaction(database, () => {
    const current = version.get()?.user_version;
    if (current === schemaVersion) {
      requireCurrentSchema(database);
      return;
    }
    if (current === previousSchemaVersion) {
      migrateSchema(database);
      return;
    }
    if (current !== 0 || database.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) {
      throw new Error('Unsupported Teams database schema version: ' + String(current));
    }

    createSchema(database);
  });
}

export function withTeamsDatabase<T>(
  directory: string,
  operation: (database: DatabaseSync) => T,
): T {
  mkdirSync(directory, { recursive: true });
  const database = new DatabaseSync(join(directory, 'bindings.sqlite'), { timeout: 5000 });
  try {
    initialize(database);
    return operation(database);
  } finally {
    database.close();
  }
}
