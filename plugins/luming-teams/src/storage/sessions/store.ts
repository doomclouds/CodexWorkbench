import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ProviderId,
  ProviderSessionId,
  SessionBinding,
  SessionKey,
} from '../../contracts/identity.ts';
import {
  SessionBusyError,
  type ProviderEndpoint,
  type SessionStore,
} from '../../core/ports/sessions.ts';
import { withTeamsDatabase } from '../database.ts';

function lockName(key: SessionKey): string {
  const digest = createHash('sha256')
    .update(JSON.stringify([key.projectId, key.memberId]))
    .digest('hex');

  return digest + '.sqlite';
}

function beginExclusive(database: DatabaseSync): void {
  try {
    database.exec('BEGIN IMMEDIATE');
  } catch (error) {
    if (error instanceof Error && 'errcode' in error && error.errcode === 5) {
      throw new SessionBusyError();
    }

    throw error;
  }
}

function readBinding(database: DatabaseSync, key: SessionKey): SessionBinding | undefined {
  const entry = database
    .prepare(
      'SELECT provider_id, session_id FROM session_bindings WHERE project_id = ? AND member_id = ?',
    )
    .get(key.projectId, key.memberId);

  if (!entry) {
    return undefined;
  }
  if (typeof entry.provider_id !== 'string' || typeof entry.session_id !== 'string') {
    throw new Error('Invalid stored session binding.');
  }

  return {
    key,
    providerId: entry.provider_id as ProviderId,
    sessionId: entry.session_id as ProviderSessionId,
  };
}

function insertBinding(
  database: DatabaseSync,
  binding: SessionBinding,
  endpoint: ProviderEndpoint,
): void {
  const result = database
    .prepare(`
      INSERT INTO session_bindings (project_id, member_id, provider_id, session_id)
      SELECT ?, m.id, m.provider_id, ?
      FROM members m
      JOIN providers p ON p.id = m.provider_id
      WHERE m.id = ? AND m.provider_id = ? AND p.kind = ?
        AND json_extract(p.settings_json, '$.entryPath') IS ?
        AND json(COALESCE(json_extract(p.settings_json, '$.args'), '[]')) = json(?)
    `)
    .run(
      binding.key.projectId,
      binding.sessionId,
      binding.key.memberId,
      binding.providerId,
      endpoint.kind,
      endpoint.entryPath,
      JSON.stringify(endpoint.args ?? []),
    );

  if (result.changes !== 1) {
    throw new Error(
      'The member no longer belongs to this provider or its startup settings changed.',
    );
  }
}

export function createSessionStore(directory: string): SessionStore {
  const root = resolve(directory);
  const lockDirectory = join(root, 'locks');
  mkdirSync(lockDirectory, { recursive: true });

  return {
    async exclusive<T>(key: SessionKey, run: () => Promise<T>): Promise<T> {
      const database = new DatabaseSync(join(lockDirectory, lockName(key)), { timeout: 0 });
      try {
        beginExclusive(database);
        return await run();
      } finally {
        database.close();
      }
    },
    find(key) {
      return withTeamsDatabase(root, (database) => readBinding(database, key));
    },
    insert(binding, endpoint) {
      withTeamsDatabase(root, (database) => insertBinding(database, binding, endpoint));
    },
  };
}
