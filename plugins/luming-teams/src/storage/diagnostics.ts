import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function withDiagnosticDirectory<T>(run: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-teams-probe-'));
  try {
    return await run(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

export function createDiscoveryPatch(cwd: string) {
  const file = join(cwd, 'patch.json');
  const patch = [{ id: 'session-persistence-jsonl', config: { root: join(cwd, 'sessions') } }];
  writeFileSync(file, JSON.stringify(patch), { flag: 'wx' });

  return file;
}
