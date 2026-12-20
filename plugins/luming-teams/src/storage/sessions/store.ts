import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { permissionModeSchema } from '../../contracts/configuration.ts';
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
      'SELECT provider_id, session_id, permission_mode FROM session_bindings WHERE project_id = ? AND member_id = ?',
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
    permissionMode: permissionModeSchema.parse(entry.permission_mode),
  };
}

const currentEndpoint = `
  m.id = ? AND m.provider_id = ? AND p.kind = ?
  AND json_extract(p.settings_json, '$.entryPath') IS ?
  AND json(COALESCE(json_extract(p.settings_json, '$.args'), '[]')) = json(?)
  AND (? = 'read-only' OR (
    p.kind = 'deepseek-harness' AND m.permission_mode = 'workspace-write' AND m.enabled=1 AND p.enabled=1
    AND json_extract(p.settings_json, '$.permissionMode') = 'workspace-write'
  ))`;

function endpointParameters(binding: SessionBinding, endpoint: ProviderEndpoint) {
  if (binding.permissionMode !== endpoint.permissionMode) {
    throw new Error('The session permission does not match its launch settings.');
  }

  return [
    binding.key.memberId,
    binding.providerId,
    endpoint.kind,
    endpoint.entryPath,
    JSON.stringify(endpoint.args ?? []),
    binding.permissionMode,
  ] as const;
}

function changedEndpoint() {
  return new Error(
    'The member no longer belongs to this provider or its startup settings changed, including permissions.',
  );
}

function insertBinding(
  database: DatabaseSync,
  binding: SessionBinding,
  endpoint: ProviderEndpoint,
): void {
  const result = database
    .prepare(`
      INSERT INTO session_bindings (project_id, member_id, provider_id, session_id, permission_mode)
      SELECT ?, m.id, m.provider_id, ?, ?
      FROM members m
      JOIN providers p ON p.id = m.provider_id
      WHERE ${currentEndpoint}
    `)
    .run(
      binding.key.projectId,
      binding.sessionId,
      binding.permissionMode,
      ...endpointParameters(binding, endpoint),
    );

  if (result.changes !== 1) {
    throw changedEndpoint();
  }
}

function replaceBinding(
  database: DatabaseSync,
  prior: SessionBinding,
  binding: SessionBinding,
  endpoint: ProviderEndpoint,
): void {
  const sameOwner =
    prior.key.projectId === binding.key.projectId &&
    prior.key.memberId === binding.key.memberId &&
    prior.providerId === binding.providerId;
  const changedSession =
    prior.permissionMode !== binding.permissionMode && prior.sessionId !== binding.sessionId;

  if (!sameOwner || !changedSession) {
    throw new Error(
      'Expected a different session for the same member and provider when permissions change.',
    );
  }

  const result = database
    .prepare(`
    UPDATE session_bindings SET session_id = ?, permission_mode = ?
    WHERE project_id = ? AND member_id = ? AND provider_id = ? AND session_id = ? AND permission_mode = ?
      AND EXISTS (SELECT 1 FROM members m JOIN providers p ON p.id = m.provider_id WHERE ${currentEndpoint})
  `)
    .run(
      binding.sessionId,
      binding.permissionMode,
      prior.key.projectId,
      prior.key.memberId,
      prior.providerId,
      prior.sessionId,
      prior.permissionMode,
      ...endpointParameters(binding, endpoint),
    );

  if (result.changes !== 1) {
    throw changedEndpoint();
  }
}

function assertCurrentBinding(
  database: DatabaseSync,
  binding: SessionBinding,
  endpoint: ProviderEndpoint,
) {
  const active = database
    .prepare(`
    SELECT 1 FROM session_bindings b
    JOIN members m ON m.id = b.member_id
    JOIN providers p ON p.id = m.provider_id
    WHERE b.project_id = ? AND b.member_id = ? AND b.provider_id = ? AND b.session_id = ?
      AND b.permission_mode = ? AND ${currentEndpoint}
  `)
    .get(
      binding.key.projectId,
      binding.key.memberId,
      binding.providerId,
      binding.sessionId,
      binding.permissionMode,
      ...endpointParameters(binding, endpoint),
    );

  if (!active) {
    throw changedEndpoint();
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
    replace(prior, binding, endpoint) {
      withTeamsDatabase(root, (database) => replaceBinding(database, prior, binding, endpoint));
    },
    assertCurrent(binding, endpoint) {
      withTeamsDatabase(root, (database) => assertCurrentBinding(database, binding, endpoint));
    },
  };
}
