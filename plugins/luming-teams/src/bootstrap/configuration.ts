import { createMemberService } from '../core/members/service.ts';
import { createProviderService } from '../core/providers/service.ts';
import {
  discoverOptions,
  testConnection,
  validateEntry,
} from '../providers/deepseek-harness/provider.ts';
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

  function diagnosticSettings() {
    const { settings } = provider.get();
    if (settings.entryPath !== null && !isDiagnosticFile(settings.entryPath)) {
      throw new Error('Configured DSH JavaScript entry path does not point to a file.');
    }

    return settings;
  }

  return {
    members: createMemberService(store),
    provider: {
      ...provider,
      async testConnection() {
        const settings = diagnosticSettings();

        return withDiagnosticDirectory((cwd) => testConnection(settings, cwd));
      },
      async discoverOptions(modelId?: string) {
        const settings = diagnosticSettings();

        return withDiagnosticDirectory((cwd) =>
          discoverOptions(
            settings,
            cwd,
            (contents) => writeDiagnosticInput(cwd, contents),
            modelId,
          ),
        );
      },
    },
  };
}
