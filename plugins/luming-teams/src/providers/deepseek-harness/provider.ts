import { dirname, join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { ProviderInput } from '../../contracts/configuration.ts';
import type { ProviderSession, SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from '../acp/client.ts';

export interface ModelSelection {
  readonly model?: string;
  readonly reasoningEffort?: string;
}

export async function configure(session: ProviderSession, selection: ModelSelection) {
  if (selection.model !== undefined) {
    await session.setOption('model', selection.model);
  }
  if (selection.reasoningEffort !== undefined) {
    await session.setOption('reasoning_effort', selection.reasoningEffort);
    if (
      selection.model !== undefined &&
      session.options.find((item) => item.id === 'model')?.currentValue !== selection.model
    ) {
      throw new Error('The configured model changed while applying reasoning effort.');
    }
  }
}

export function validateEntry(entry?: string): void {
  if (entry !== undefined && !isFullyQualifiedPath(entry, sep)) {
    throw new Error('Expected an absolute DSH JavaScript entry path.');
  }
}

type Timeouts = Pick<ProviderInput['settings'], 'controlTimeoutMs' | 'promptTimeoutMs'>;

function command(entry?: string, settings?: Timeouts) {
  validateEntry(entry);
  const script =
    entry ?? join(dirname(execPath), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
  const useNode = entry !== undefined || platform === 'win32';

  return {
    id: 'deepseek-harness',
    command: useNode ? execPath : 'dsh',
    args: [...(useNode ? [script] : []), '--profile', 'acp'],
    env: { ...env, DSH_PERMISSION_MODE: 'read-only' },
    controlTimeoutMs: settings?.controlTimeoutMs,
    promptTimeoutMs: settings?.promptTimeoutMs,
  };
}

export function createDeepSeekProvider(entry?: string, settings?: Timeouts): SessionProvider {
  return createAcpProvider(command(entry, settings));
}

export async function testConnection(settings: ProviderInput['settings'], cwd: string) {
  return testAcpConnection(command(settings.entryPath ?? undefined, settings), cwd);
}

export async function discoverOptions(
  settings: ProviderInput['settings'],
  cwd: string,
  patchPath: string,
  modelId?: string,
) {
  if (!isFullyQualifiedPath(patchPath, sep)) {
    throw new Error('Expected an absolute diagnostic patch path.');
  }

  const probe = command(settings.entryPath ?? undefined, settings);
  const provider = createAcpProvider({ ...probe, args: [...probe.args, '--patch', patchPath] });
  const session = await provider.open(cwd);
  try {
    if (modelId !== undefined) {
      await session.setOption('model', modelId);
    }

    return session.options;
  } finally {
    await session.close();
  }
}
