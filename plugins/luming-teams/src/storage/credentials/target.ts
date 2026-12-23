import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { env, execPath, platform } from 'node:process';
import { desktopBinding, desktopWrapper } from './desktop.ts';

export async function installedEntry(findWindows: () => Promise<string | undefined>) {
  if (platform === 'win32') {
    return findWindows();
  }
  if (platform !== 'darwin') {
    return undefined;
  }

  const candidates = (env.PATH ?? '')
    .split(delimiter)
    .filter(isAbsolute)
    .map((directory) => join(directory, 'dsh'));
  candidates.push('/Applications/DeepSeek Harness.app' + desktopWrapper);
  for (const candidate of candidates) {
    try {
      return await realpath(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
  return undefined;
}

interface CredentialTarget {
  script: string;
  desktopExecutable?: string;
  target: string;
}

export async function credentialTarget(
  installed: string,
  requested: string | null,
): Promise<CredentialTarget | undefined> {
  if (!isAbsolute(installed) || (requested !== null && !isAbsolute(requested))) {
    return undefined;
  }

  const script = await realpath(installed);
  if (requested !== null && (await realpath(requested)) !== script) {
    return undefined;
  }
  if (platform === 'darwin' && script.endsWith(desktopWrapper)) {
    return desktopBinding(script);
  }

  const root = dirname(dirname(script));
  if (
    script !==
    join(dirname(dirname(dirname(root))), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  ) {
    return undefined;
  }

  const manifest = await readFile(join(root, 'package.json'), 'utf8');
  const metadata = JSON.parse(manifest) as {
    name?: string;
    bin?: { dsh?: string };
    version?: string;
  };

  if (
    metadata.name !== '@deepseek-ai/dsh' ||
    metadata.bin?.dsh !== 'lib/bin.js' ||
    !metadata.version
  ) {
    return undefined;
  }

  const digest = createHash('sha256')
    .update(
      JSON.stringify([
        'https://api.deepseek.com/anthropic',
        await realpath(execPath),
        script,
        manifest,
      ]),
    )
    .update(await readFile(script))
    .update(await readFile(join(root, 'lib', 'profile-boot.js')))
    .digest('hex');

  return { script, target: 'CodexWorkbench/luming-teams/deepseek-api-key/' + digest };
}

export function managedLocations(runtime: string) {
  return {
    launcher: join(runtime, 'dsh-launch.mjs'),
    sessions: join(env.DSH_HOME || join(homedir(), '.dsh'), 'sessions'),
  };
}
