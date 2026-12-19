import { realpathSync, statSync } from 'node:fs';
import { sep } from 'node:path';
import { isFullyQualifiedPath } from '../core/projects/paths.ts';

export interface BoundProject {
  readonly root: string;
  assertCurrent(): void;
}

export function bindProject(directory: string): BoundProject {
  if (!isFullyQualifiedPath(directory, sep)) {
    throw new Error('Expected an absolute project root.');
  }

  const root = realpathSync.native(directory);
  const original = statSync(root, { bigint: true });
  if (!original.isDirectory()) {
    throw new Error('Expected a project directory.');
  }

  return {
    root,
    assertCurrent() {
      const current = statSync(root, { bigint: true });
      if (
        current.dev !== original.dev ||
        current.ino !== original.ino ||
        realpathSync.native(root) !== root
      ) {
        throw new Error('The authorized project directory has changed.');
      }
    },
  };
}
