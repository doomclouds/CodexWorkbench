import { createMemberService } from '../core/members/service.ts';
import { createProviderService } from '../core/providers/service.ts';
import {
  discoverOptions,
  testConnection,
  validateEntry,
} from '../providers/deepseek-harness/provider.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import { createDiscoveryPatch, withDiagnosticDirectory } from '../storage/diagnostics.ts';
import { teamsHome } from '../storage/home.ts';

export function createTeamConfiguration(directory = teamsHome()) {
  const store = createConfigurationStore(directory);
  const provider = createProviderService(store, validateEntry);

  return {
    members: createMemberService(store),
    provider: {
      ...provider,
      testConnection() {
        const { settings } = provider.get();

        return withDiagnosticDirectory((cwd) => testConnection(settings, cwd));
      },
      discoverOptions(modelId?: string) {
        const { settings } = provider.get();

        return withDiagnosticDirectory((cwd) =>
          discoverOptions(settings, cwd, createDiscoveryPatch(cwd), modelId),
        );
      },
    },
  };
}
