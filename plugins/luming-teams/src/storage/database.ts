import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrateVersionZero, readSchemaVersion, schemaVersion } from './migrations.ts';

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

function migrate(database: DatabaseSync): void {
  if (readSchemaVersion(database) === schemaVersion) {
    return;
  }

  transaction(database, () => {
    if (readSchemaVersion(database) === 0) {
      migrateVersionZero(database);
    }
  });
}

export function withTeamsDatabase<T>(
  directory: string,
  operation: (database: DatabaseSync) => T,
): T {
  mkdirSync(directory, { recursive: true });
  const database = new DatabaseSync(join(directory, 'bindings.sqlite'), { timeout: 5000 });
  try {
    migrate(database);
    return operation(database);
  } finally {
    database.close();
  }
}
