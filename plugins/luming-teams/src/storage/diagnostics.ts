import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

export function isDiagnosticFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

export function writeDiagnosticInput(cwd: string, contents: string) {
  const file = join(cwd, 'input.json');
  writeFileSync(file, contents, { flag: 'wx' });

  return file;
}
