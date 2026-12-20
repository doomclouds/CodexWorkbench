import { createMemberService } from '../core/members/service.ts';
import { createProviderService } from '../core/providers/service.ts';
import {
  discoverLocalOptions,
  testLocalConnection,
  validateEntry,
} from '../providers/acp/provider.ts';
import { discoverOptions, testConnection } from '../providers/deepseek-harness/provider.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import {
  isDiagnosticFile,
  withDiagnosticDirectory,
  writeDiagnosticInput,
} from '../storage/diagnostics.ts';
import { teamsHome } from '../storage/home.ts';

export function createTeamConfiguration(directory = teamsHome()) {
  const store = createConfigurationStore(directory);
  const provider = createProviderService(store, validateEntry);

  function diagnosticProvider(id: string) {
    const current = provider.get(id);
    if (current.settings.entryPath !== null && !isDiagnosticFile(current.settings.entryPath)) {
      throw new Error('Configured provider entry path does not point to a file.');
    }

    return current;
  }

  return {
    members: createMemberService(store),
    provider: {
      ...provider,
      async testConnection(id: string) {
        const configuration = diagnosticProvider(id);

        return withDiagnosticDirectory((cwd) =>
          configuration.kind === 'deepseek-harness'
            ? testConnection(configuration.settings, cwd, configuration.id)
            : testLocalConnection(configuration, cwd),
        );
      },
      async discoverOptions(id: string, modelId?: string) {
        const configuration = diagnosticProvider(id);

        const options = await withDiagnosticDirectory((cwd) =>
          configuration.kind === 'deepseek-harness'
            ? discoverOptions(
                configuration.settings,
                cwd,
                (contents) => writeDiagnosticInput(cwd, contents),
                configuration.id,
                modelId,
              )
            : discoverLocalOptions(configuration, cwd, modelId),
        );
        store.rememberModelNames(configuration, options);
        return options;
      },
    },
  };
}
