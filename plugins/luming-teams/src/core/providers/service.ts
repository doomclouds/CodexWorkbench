import { parseProvider, type ProviderInput } from '../../contracts/configuration.ts';
import type { ConfigurationStore } from '../ports/configuration.ts';
import { checkRevision } from '../revision.ts';

export function createProviderService(
  store: ConfigurationStore,
  validateEntry: (entry?: string) => void,
) {
  return {
    get: () => store.getProvider(),
    update(revision: number, changes: Partial<ProviderInput>) {
      const { name, enabled, settings } = store.getProvider();
      const input = parseProvider({ name, enabled, settings, ...changes });
      validateEntry(input.settings.entryPath ?? undefined);

      return store.updateProvider(input, checkRevision(revision));
    },
    usage() {
      return store
        .listMembers()
        .map(({ id, name, avatar, modelId, enabled }) => ({ id, name, avatar, modelId, enabled }));
    },
  };
}
