import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { env, execPath } from 'node:process';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { agentEnvironment } from '../acp/environment.ts';

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return false;
    }

    throw error;
  }
}

async function npmPrefix(nodeDirectory: string): Promise<string | undefined> {
  const script = join(nodeDirectory, 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (!(await isFile(script))) {
    return undefined;
  }

  return new Promise((resolve) => {
    execFile(
      execPath,
      [script, 'prefix', '--global'],
      {
        cwd: nodeDirectory,
        env: agentEnvironment(),
        shell: false,
        windowsHide: true,
        timeout: 2000,
        maxBuffer: 32768,
      },
      (error, stdout) => {
        const prefix = stdout.trim();
        if (error || /[\r\n\0]/u.test(prefix)) {
          resolve(undefined);
          return;
        }

        resolve(isFullyQualifiedPath(prefix, '\\') ? prefix : undefined);
      },
    );
  });
}

export async function findWindowsDshEntry(): Promise<string | undefined> {
  const nodeDirectory = dirname(execPath);
  const prefix = await npmPrefix(nodeDirectory);
  const appData = env.APPDATA;
  const appDataPrefix =
    appData && isFullyQualifiedPath(appData, '\\') ? join(appData, 'npm') : undefined;
  const candidates = [prefix, appDataPrefix, nodeDirectory];

  for (const candidate of candidates) {
    if (!candidate || !isFullyQualifiedPath(candidate, '\\')) {
      continue;
    }

    const script = join(candidate, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
    if (await isFile(script)) {
      return script;
    }
  }

  return undefined;
}
