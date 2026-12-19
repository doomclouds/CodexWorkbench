import { dirname, join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { ProviderSession, SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider } from '../acp/client.ts';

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
  }
}

export function createDeepSeekProvider(entry?: string): SessionProvider {
  if (entry !== undefined && !isFullyQualifiedPath(entry, sep)) {
    throw new Error('Expected an absolute DSH JavaScript entry path.');
  }

  const script =
    entry ?? join(dirname(execPath), 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
  const useNode = entry !== undefined || platform === 'win32';

  return createAcpProvider({
    id: 'deepseek-harness',
    command: useNode ? execPath : 'dsh',
    args: [...(useNode ? [script] : []), '--profile', 'acp'],
    env: { ...env, DSH_PERMISSION_MODE: 'read-only' },
  });
}
