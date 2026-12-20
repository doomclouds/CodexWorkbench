import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function createPermissionPatch(contents: string) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-permission-'));
  const path = join(directory, 'permission.json');
  function dispose() {
    rmSync(directory, { recursive: true, force: true });
  }

  try {
    writeFileSync(path, contents, { flag: 'wx' });
    return { path, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
