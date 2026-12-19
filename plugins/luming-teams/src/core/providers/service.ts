import {
  defaultProviderId,
  parseProvider,
  parseProviderDraft,
  parseProviderId,
  type ProviderDraft,
  type ProviderInput,
} from '../../contracts/configuration.ts';
import type { ConfigurationStore } from '../ports/configuration.ts';
import { checkRevision } from '../revision.ts';

export function createProviderService(
  store: ConfigurationStore,
  validateEntry: (entry?: string) => void,
) {
  return {
    list: () => store.listProviders(),
    get: (id: string = defaultProviderId) => store.getProvider(parseProviderId(id)),
    create(draft: ProviderDraft) {
      const input = parseProviderDraft(draft);
      validateEntry(input.settings.entryPath ?? undefined);

      return store.createProvider(input);
    },
    update(revision: number, changes: Partial<ProviderInput>, id: string = defaultProviderId) {
      return store.updateProvider(parseProviderId(id), checkRevision(revision), (current) => {
        const { name, enabled, settings, kind } = current;
        const input = parseProvider({ name, enabled, settings, ...changes });
        parseProviderDraft({ ...input, kind });
        validateEntry(input.settings.entryPath ?? undefined);

        return input;
      });
    },
    remove(id: string, revision: number) {
      store.deleteProvider(parseProviderId(id), checkRevision(revision));
    },
    references(id: string = defaultProviderId) {
      return store.providerReferences(parseProviderId(id));
    },
    usage(id: string = defaultProviderId) {
      return store.readCatalog((catalog) => {
        const provider = catalog.getProvider(parseProviderId(id));

        return catalog
          .listMembers()
          .filter((member) => member.providerId === provider.id)
          .map(({ id, name, avatar, modelId, enabled }) => ({
            id,
            name,
            avatar,
            modelId,
            enabled,
          }));
      });
    },
  };
}
