import { dirname, join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { PermissionMode, ProviderInput } from '../../contracts/configuration.ts';
import type { ProviderId } from '../../contracts/identity.ts';
import type { SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from '../acp/client.ts';
import { readSessionOptions, validateEntry } from '../acp/provider.ts';

type WritePatch = (contents: string) => { path: string; dispose(): void };

function permissionPatch(mode: PermissionMode) {
  return [
    { id: 'sandbox-policy', config: { mode } },
    { id: 'approval', config: { policy: 'ask' } },
    {
      id: 'permission',
      config: {
        defaultPreset: mode,
        presets: {
          'read-only': { sandbox: 'read-only', approval: 'ask' },
          'workspace-write': { sandbox: 'workspace-write', approval: 'ask' },
        },
      },
    },
  ];
}

function command(
  settings: ProviderInput['settings'],
  id: ProviderId,
  mode: PermissionMode,
  patch: string,
) {
  const entry = settings.entryPath ?? undefined;
  validateEntry(entry);
  if (!isFullyQualifiedPath(patch, sep)) {
    throw new Error('Expected an absolute permission patch path.');
  }

  const script =
    entry ?? join(dirname(execPath), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
  const useNode = entry !== undefined || platform === 'win32';

  return {
    id,
    command: useNode ? execPath : 'dsh',
    args: [...(useNode ? [script] : []), '--profile', 'acp', '--patch', patch],
    env: { ...env, DSH_PERMISSION_MODE: mode },
    controlTimeoutMs: settings.controlTimeoutMs,
    promptTimeoutMs: settings.promptTimeoutMs,
  };
}

export function createDeepSeekProvider(
  settings: ProviderInput['settings'],
  id: ProviderId,
  mode: PermissionMode,
  writePatch: WritePatch,
): SessionProvider {
  return {
    id,
    async open(cwd, previous, observer) {
      const patch = writePatch(JSON.stringify(permissionPatch(mode)));
      try {
        const provider = createAcpProvider(command(settings, id, mode, patch.path));
        const session = await provider.open(cwd, previous, observer);
        return {
          id: session.id,
          get options() {
            return session.options;
          },
          setOption: (id, value) => session.setOption(id, value),
          prompt: (text, controls) => session.prompt(text, controls),
          async close() {
            try {
              await session.close();
            } finally {
              patch.dispose();
            }
          },
        };
      } catch (error) {
        patch.dispose();
        throw error;
      }
    },
  };
}

export async function testConnection(
  settings: ProviderInput['settings'],
  cwd: string,
  id: ProviderId,
  writePatch: WritePatch,
) {
  const patch = writePatch(JSON.stringify(permissionPatch('read-only')));
  try {
    return await testAcpConnection(command(settings, id, 'read-only', patch.path), cwd);
  } finally {
    patch.dispose();
  }
}

export async function discoverOptions(
  settings: ProviderInput['settings'],
  cwd: string,
  writeInput: (contents: string) => string,
  id: ProviderId,
  modelId?: string,
) {
  const patch = [
    ...permissionPatch('read-only'),
    { id: 'session-persistence-jsonl', config: { root: join(cwd, 'sessions') } },
  ];
  const patchPath = writeInput(JSON.stringify(patch));
  const provider = createAcpProvider(command(settings, id, 'read-only', patchPath));
  return readSessionOptions(provider, cwd, modelId);
}
