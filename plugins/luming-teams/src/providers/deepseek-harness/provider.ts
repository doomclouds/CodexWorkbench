import { join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { PermissionMode, ProviderInput } from '../../contracts/configuration.ts';
import type { ProviderId } from '../../contracts/identity.ts';
import type { OpenMemberBridge, SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from '../acp/client.ts';
import { readSessionOptions, validateEntry } from '../acp/provider.ts';
import { findWindowsDshEntry } from './entry.ts';

type WritePatch = (contents: string) => { path: string; dispose(): void };

function startupPatch(mode: PermissionMode) {
  return [
    { id: 'acp', inject: ['acpAppStartup', 'credentials'] },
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

async function command(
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

  const script = entry ?? (platform === 'win32' ? await findWindowsDshEntry() : undefined);
  if (platform === 'win32' && !script) {
    throw new Error('DeepSeek Harness entry not found.');
  }

  return {
    id,
    command: script ? execPath : 'dsh',
    args: [...(script ? [script] : []), '--profile', 'acp', '--patch', patch],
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
  openMemberBridge?: OpenMemberBridge,
): SessionProvider {
  return {
    id,
    async open(cwd, previous, observer) {
      const patch = writePatch(JSON.stringify(startupPatch(mode)));
      try {
        const provider = createAcpProvider(
          await command(settings, id, mode, patch.path),
          openMemberBridge,
        );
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
  const patch = writePatch(JSON.stringify(startupPatch('read-only')));
  try {
    return await testAcpConnection(await command(settings, id, 'read-only', patch.path), cwd);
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
    ...startupPatch('read-only'),
    { id: 'session-persistence-jsonl', config: { root: join(cwd, 'sessions') } },
  ];
  const patchPath = writeInput(JSON.stringify(patch));
  const provider = createAcpProvider(await command(settings, id, 'read-only', patchPath));
  return readSessionOptions(provider, cwd, modelId);
}
