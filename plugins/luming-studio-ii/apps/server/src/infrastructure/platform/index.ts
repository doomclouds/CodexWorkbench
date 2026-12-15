import { DatabaseSync } from 'node:sqlite';
import type { SQLOutputValue } from 'node:sqlite';

export { loadGuestWebAssets } from './guest-web-assets.js';
export {
  instanceVariable,
  readIdentity,
  readServiceBuild,
  runtimeProtocol,
  versionVariable,
} from './managed-service-protocol.js';
export { createServiceLifecycle } from './service-lifecycle.js';
export { createMcpSpool } from './mcp-spool.js';
export { createMcpFileAccess } from './mcp-files.js';
export { renderSvgPng, renderSvgPreviewPng, validateSvgUpload } from './png-renderer/index.js';
export { createSvgPreviewCache } from './svg-preview/index.js';

export type SqliteConnection = Pick<DatabaseSync, 'exec' | 'prepare'>;
export type SqliteRow = Record<string, SQLOutputValue>;

export interface SqliteDatabase {
  read<T>(work: (connection: SqliteConnection) => T): T;
  write<T>(work: (connection: SqliteConnection) => T): T;
  close(): void;
}

export function readOperation<Args extends unknown[], Result>(
  database: SqliteDatabase,
  query: (connection: SqliteConnection, ...args: Args) => Result,
) {
  return (...args: Args) => database.read((connection) => query(connection, ...args));
}

export function commitChange<T>(
  database: SqliteDatabase,
  onChanged: (() => void) | undefined,
  write: (connection: SqliteConnection) => { result: T; changed: boolean },
): T {
  const { result, changed } = database.write(write);
  if (changed) {
    onChanged?.();
  }

  return result;
}

function rollback(connection: DatabaseSync, error: unknown): never {
  if (!connection.isTransaction) {
    throw error;
  }

  try {
    connection.exec('ROLLBACK');
  } catch (rollbackError) {
    throw new AggregateError(
      [error, rollbackError],
      'Failed to roll back the SQLite transaction.',
      {
        cause: rollbackError,
      },
    );
  }

  throw error;
}

function transaction<T>(
  connection: DatabaseSync,
  begin: 'BEGIN' | 'BEGIN IMMEDIATE',
  work: (connection: SqliteConnection) => T,
): T {
  connection.exec(begin);

  try {
    const result = work(connection);
    connection.exec('COMMIT');

    return result;
  } catch (error) {
    return rollback(connection, error);
  }
}

function naturalNameKey(value: SQLOutputValue) {
  if (typeof value !== 'string') {
    return null;
  }

  return value.toLowerCase().replace(/\d+/gu, (part) => {
    const digits = part.replace(/^0+/u, '');
    return String(digits.length).padStart(3, '0') + digits;
  });
}

export function openSqliteDatabase(filename: string): SqliteDatabase {
  const connection = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
  connection.function('studio_unicode_lower', { deterministic: true, directOnly: true }, (value) =>
    typeof value === 'string' ? value.toLocaleLowerCase() : null,
  );
  connection.function(
    'studio_natural_name',
    { deterministic: true, directOnly: true },
    naturalNameKey,
  );

  return {
    read: (work) => transaction(connection, 'BEGIN', work),
    write: (work) => transaction(connection, 'BEGIN IMMEDIATE', work),
    close: () => connection.close(),
  };
}
