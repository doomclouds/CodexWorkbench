import { dirname, join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { ProviderInput } from '../../contracts/configuration.ts';
import type { ProviderId } from '../../contracts/identity.ts';
import type { SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from '../acp/client.ts';
import { readSessionOptions, validateEntry } from '../acp/provider.ts';

function command(settings: ProviderInput['settings'], id: ProviderId) {
  const entry = settings.entryPath ?? undefined;
  validateEntry(entry);
  const script =
    entry ?? join(dirname(execPath), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
  const useNode = entry !== undefined || platform === 'win32';

  return {
    id,
    command: useNode ? execPath : 'dsh',
    args: [...(useNode ? [script] : []), '--profile', 'acp'],
    env: { ...env, DSH_PERMISSION_MODE: 'read-only' },
    controlTimeoutMs: settings.controlTimeoutMs,
    promptTimeoutMs: settings.promptTimeoutMs,
  };
}

export function createDeepSeekProvider(
  settings: ProviderInput['settings'],
  id: ProviderId,
): SessionProvider {
  return createAcpProvider(command(settings, id));
}

export async function testConnection(
  settings: ProviderInput['settings'],
  cwd: string,
  id: ProviderId,
) {
  return testAcpConnection(command(settings, id), cwd);
}

export async function discoverOptions(
  settings: ProviderInput['settings'],
  cwd: string,
  writeInput: (contents: string) => string,
  id: ProviderId,
  modelId?: string,
) {
  const patch = [{ id: 'session-persistence-jsonl', config: { root: join(cwd, 'sessions') } }];
  const patchPath = writeInput(JSON.stringify(patch));
  if (!isFullyQualifiedPath(patchPath, sep)) {
    throw new Error('Expected an absolute diagnostic patch path.');
  }

  const probe = command(settings, id);
  const provider = createAcpProvider({ ...probe, args: [...probe.args, '--patch', patchPath] });
  return readSessionOptions(provider, cwd, modelId);
}
