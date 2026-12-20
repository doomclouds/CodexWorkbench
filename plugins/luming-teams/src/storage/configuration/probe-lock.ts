import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';

export function probeLockPath(directory: string, { id, revision }: ProviderConfiguration) {
  const root = join(realpathSync(directory), 'provider-probes');
  mkdirSync(root, { recursive: true });
  const digest = createHash('sha256')
    .update(JSON.stringify([id, revision]))
    .digest('hex');

  return join(root, digest + '.sqlite');
}

export function tryAcquireProbeLock(path: string): (() => void) | undefined {
  const database = new DatabaseSync(path, { timeout: 0 });
  try {
    database.exec('BEGIN IMMEDIATE');
  } catch (error) {
    database.close();
    if (error instanceof Error && 'errcode' in error && error.errcode === 5) {
      return undefined;
    }

    throw error;
  }

  return () => database.close();
}
