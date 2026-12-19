import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';

export function projectRoot(directory: string): string {
  if (!isAbsolute(directory)) {
    throw new Error('Expected an absolute project root.');
  }

  const root = realpathSync.native(directory);
  if (!statSync(root).isDirectory()) {
    throw new Error('Expected a project directory.');
  }

  return root;
}
