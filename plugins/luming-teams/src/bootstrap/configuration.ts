import type { ProviderConfiguration } from '../contracts/configuration.ts';
import { maintenanceDue, type DiscoverySnapshot, type Probe } from '../contracts/provider-state.ts';
import { createMemberService } from '../core/members/service.ts';
import { createProviderService } from '../core/providers/service.ts';
import {
  diagnosticStatus,
  discoverLocalOptions,
  testLocalConnection,
  validateEntry,
} from '../providers/acp/provider.ts';
import { discoverOptions, testConnection } from '../providers/deepseek-harness/provider.ts';
import { probeLockPath, tryAcquireProbeLock } from '../storage/configuration/probe-lock.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import {
  isDiagnosticFile,
  withDiagnosticDirectory,
  writeDiagnosticInput,
} from '../storage/diagnostics.ts';
import { teamsHome } from '../storage/home.ts';
import { createPermissionPatch } from '../storage/sessions/permission-patch.ts';
import type { Credentials } from './credentials.ts';

type Connection = Awaited<ReturnType<typeof testConnection>>;

const tests = new Map<string, Promise<Connection>>();
const discoveries = new Map<string, Promise<DiscoverySnapshot>>();

function trackProbe<T>(pending: Map<string, Promise<T>>, key: string, run: () => Promise<T>) {
  const result = run().finally(() => {
    pending.delete(key);
  });
  pending.set(key, result);

  return result;
}

async function forceProbe<T>(
  pending: Map<string, Promise<T>>,
  key: string,
  path: string,
  run: () => Promise<T>,
) {
  const existing = pending.get(key);
  if (existing) {
    return existing;
  }

  const release = tryAcquireProbeLock(path);
  if (!release) {
    throw new Error('A provider diagnostic is already in progress.');
  }

  try {
    return await trackProbe(pending, key, run);
  } finally {
    release();
  }
}

function discoveryKey(path: string, modelId?: string) {
  return JSON.stringify([path, modelId]);
}

export function createTeamConfiguration(directory = teamsHome(), credentials?: Credentials) {
  const store = createConfigurationStore(directory);
  const provider = createProviderService(store, validateEntry);

  function diagnosticProvider(id: string, expectedRevision?: number) {
    const current = provider.get(id);
    if (expectedRevision !== undefined && current.revision !== expectedRevision) {
      throw new Error('Configuration revision conflict. Reload before probing.');
    }

    return current;
  }

  function maintenanceProvider(id: string, revision: number) {
    const current = provider.list().find((entry) => entry.id === id);
    if (!current?.enabled || current.revision !== revision) {
      return undefined;
    }

    return current;
  }

  async function probe<T>(
    configuration: ProviderConfiguration,
    discovery: boolean,
    run: (cwd: string) => Promise<T>,
    details: (result: T) => Pick<Probe, 'options' | 'modelId'> = () => ({}),
  ) {
    let result: T;
    try {
      const { entryPath } = configuration.settings;
      if (entryPath !== null && !isDiagnosticFile(entryPath)) {
        throw new Error('Configured provider entry path does not point to a file.');
      }

      result = await withDiagnosticDirectory(run);
    } catch (error) {
      const status = diagnosticStatus(error);
      store.recordProbe(configuration, { at: Date.now(), status, discovery });
      throw error;
    }

    const observedAt = Date.now();
    store.recordProbe(configuration, {
      at: observedAt,
      status: 'ready',
      discovery,
      ...details(result),
    });

    return { observedAt, result };
  }

  async function runTest(configuration: ProviderConfiguration) {
    const { result } = await probe(configuration, false, (cwd) =>
      configuration.kind === 'deepseek-harness'
        ? testConnection(
            configuration.settings,
            cwd,
            configuration.id,
            createPermissionPatch,
            credentials,
          )
        : testLocalConnection(configuration, cwd),
    );

    return result;
  }

  async function runDiscovery(configuration: ProviderConfiguration, modelId?: string) {
    const { observedAt, result } = await probe(
      configuration,
      modelId === undefined,
      (cwd) =>
        configuration.kind === 'deepseek-harness'
          ? discoverOptions(
              configuration.settings,
              cwd,
              (contents) => writeDiagnosticInput(cwd, contents),
              configuration.id,
              modelId,
              credentials,
            )
          : discoverLocalOptions(configuration, cwd, modelId),
      (options) => ({ options, modelId }),
    );

    return { observedAt, options: result };
  }

  async function discoverSnapshot(id: string, modelId?: string, expectedRevision?: number) {
    const configuration = diagnosticProvider(id, expectedRevision);
    const path = probeLockPath(directory, configuration);

    return forceProbe(discoveries, discoveryKey(path, modelId), path, () =>
      runDiscovery(configuration, modelId),
    );
  }

  return {
    members: createMemberService(store),
    provider: {
      ...provider,
      async credential(
        action: Parameters<Credentials['manage']>[0],
        id: string,
        expectedRevision: number,
      ) {
        const current = diagnosticProvider(id, expectedRevision);
        if (!credentials || current.kind !== 'deepseek-harness') {
          throw new Error('System credential management is unavailable.');
        }

        const result = await credentials.manage(action, current);
        diagnosticProvider(id, expectedRevision);
        return result;
      },
      async testConnection(id: string, expectedRevision?: number) {
        const configuration = diagnosticProvider(id, expectedRevision);
        const path = probeLockPath(directory, configuration);

        return forceProbe(tests, path, path, () => runTest(configuration));
      },
      discoverSnapshot,
      async discoverOptions(id: string, modelId?: string, expectedRevision?: number) {
        return (await discoverSnapshot(id, modelId, expectedRevision)).options;
      },
      async maintain(id: string, expectedRevision: number): Promise<void> {
        const initial = maintenanceProvider(id, expectedRevision);
        if (!initial || !maintenanceDue(store.providerState(initial))) {
          return;
        }

        const path = probeLockPath(directory, initial);
        const release = tryAcquireProbeLock(path);
        if (!release) {
          return;
        }

        try {
          const current = maintenanceProvider(id, expectedRevision);
          if (!current) {
            return;
          }

          const due = maintenanceDue(store.providerState(current));
          if (due === 'discover') {
            await trackProbe(discoveries, discoveryKey(path), () => runDiscovery(current));
          } else if (due === 'test') {
            await trackProbe(tests, path, () => runTest(current));
          }
        } finally {
          release();
        }
      },
    },
  };
}
