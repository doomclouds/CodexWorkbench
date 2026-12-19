import { realpathSync, statSync } from 'node:fs';
import { sep } from 'node:path';
import { isFullyQualifiedPath } from '../core/projects/paths.ts';

export function projectRoot(directory: string): string {
  if (!isFullyQualifiedPath(directory, sep)) {
    throw new Error('Expected an absolute project root.');
  }

  const root = realpathSync.native(directory);
  if (!statSync(root).isDirectory()) {
    throw new Error('Expected a project directory.');
  }

  return root;
}
