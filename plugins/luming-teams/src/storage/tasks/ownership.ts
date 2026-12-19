import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function taskOwnership(directory: string) {
  const root = join(directory, 'locks', 'tasks');
  mkdirSync(root, { recursive: true });

  function acquire(id: string) {
    if (!/^[a-f0-9-]{36}$/u.test(id)) {
      throw new Error('Invalid execution lock ID.');
    }

    const lock = new DatabaseSync(join(root, id + '.sqlite'), { timeout: 0 });
    try {
      lock.exec('BEGIN IMMEDIATE');
    } catch (error) {
      lock.close();
      if (error instanceof Error && 'errcode' in error && error.errcode === 5) {
        return undefined;
      }

      throw error;
    }

    return () => lock.close();
  }

  return { newId: () => randomUUID(), acquire };
}
