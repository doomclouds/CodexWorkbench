import type { ProviderConfiguration } from '../contracts/configuration.ts';
import { ProviderExecutionError } from '../contracts/provider.ts';
import { findWindowsDshEntry } from '../providers/deepseek-harness/entry.ts';
import { createSystemCredentialStore } from '../storage/credentials/system.ts';
import {
  credentialTarget,
  installedEntry,
  managedLocations,
} from '../storage/credentials/target.ts';

type CredentialAction =
  | 'providerCredentialStatus'
  | 'setProviderCredential'
  | 'deleteProviderCredential';

export async function resolveCredential(entry: string | null) {
  const installed = await installedEntry(findWindowsDshEntry);
  if (!installed) {
    return undefined;
  }

  const binding = await credentialTarget(installed, entry);
  return (
    binding && {
      script: binding.script,
      desktopExecutable: binding.desktopExecutable,
      store: createSystemCredentialStore(binding.target),
    }
  );
}

export function createCredentials(runtime: string, resolve = resolveCredential) {
  async function identify(entry: string | null) {
    try {
      return await resolve(entry);
    } catch (error) {
      throw new ProviderExecutionError('credential_untrusted', undefined, error);
    }
  }
  return {
    ...managedLocations(runtime),
    async authorize(entry: string | null) {
      const binding = await identify(entry);
      if (!binding) {
        if (entry !== null) {
          return undefined;
        }

        throw new ProviderExecutionError('credential_untrusted');
      }
      const key = await binding.store.read().catch((error: unknown) => {
        throw new ProviderExecutionError('credential_unavailable', undefined, error);
      });

      if (!key) {
        throw new ProviderExecutionError('credential_unavailable');
      }

      return {
        script: binding.script,
        desktopExecutable: binding.desktopExecutable,
        sendCredential: () => key,
      };
    },
    async manage(action: CredentialAction, provider: ProviderConfiguration) {
      const binding =
        provider.kind === 'deepseek-harness' && (await identify(provider.settings.entryPath));

      if (!binding) {
        return {
          status: 'current' as const,
          configured: false,
          canManage: false,
          reason: '无法验证 DSH 入口。请使用官方 npm 安装或 macOS 官方桌面版，并检查启动路径。',
        };
      }

      const { store } = binding;
      try {
        let status: 'current' | 'changed' | 'cancelled' = 'current';
        if (action !== 'providerCredentialStatus') {
          const result =
            action === 'setProviderCredential'
              ? await store.promptUpdate()
              : await store.promptDelete();
          status = result === 'cancelled' ? 'cancelled' : 'changed';
        }
        return { status, configured: await store.has(), canManage: true };
      } catch (error) {
        throw new ProviderExecutionError('credential_unavailable', undefined, error);
      }
    },
  };
}

export type Credentials = ReturnType<typeof createCredentials>;
