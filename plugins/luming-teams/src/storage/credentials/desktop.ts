import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

export const desktopWrapper = '/Contents/Resources/runtime/cli/bin/dsh';

const requirement =
  'anchor apple generic and identifier "com.deepseek.dsh" and ' +
  'certificate leaf[subject.OU] = "NAN929V4UM" and ' +
  'certificate leaf[field.1.2.840.113635.100.6.1.13] exists';

function verifySignature(app: string) {
  return new Promise<boolean>((resolve, reject) => {
    execFile(
      '/usr/bin/codesign',
      ['--verify', '--strict', '-R=' + requirement, app],
      { env: {}, timeout: 10000, maxBuffer: 32768 },
      (error) => {
        if (error && (error.killed || typeof error.code !== 'number')) {
          reject(error);
          return;
        }
        resolve(!error);
      },
    );
  });
}

export async function desktopBinding(wrapper: string) {
  const app = wrapper.slice(0, -desktopWrapper.length);
  if (!app.endsWith('.app') || !(await verifySignature(app))) {
    return undefined;
  }

  const contents = join(app, 'Contents');
  const desktopExecutable = join(contents, 'MacOS', 'DeepSeek Harness');
  const archive = join(contents, 'Resources', 'app.asar');
  if (
    (await realpath(desktopExecutable)) !== desktopExecutable ||
    (await realpath(archive)) !== archive
  ) {
    return undefined;
  }

  const script = join(archive, 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
  const digest = createHash('sha256')
    .update(JSON.stringify(['https://api.deepseek.com/anthropic', desktopExecutable, script]))
    .update(await readFile(join(contents, '_CodeSignature', 'CodeResources')))
    .update(await readFile(desktopExecutable))
    .digest('hex');

  return {
    script,
    desktopExecutable,
    target: 'CodexWorkbench/luming-teams/deepseek-api-key/' + digest,
  };
}
