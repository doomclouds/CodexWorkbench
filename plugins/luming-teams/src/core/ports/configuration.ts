import type {
  Member,
  MemberInput,
  MemberReferences,
  ProviderConfiguration,
  ProviderDraft,
  ProviderInput,
  ProviderReferences,
} from '../../contracts/configuration.ts';
import type { MemberId, ProviderId, SessionBinding } from '../../contracts/identity.ts';
import type { ProviderOption } from '../../contracts/provider.ts';

export interface ConfigurationSnapshot {
  readonly member: Member;
  readonly provider: ProviderConfiguration;
}

interface MemberCatalog {
  getProvider(id: ProviderId): ProviderConfiguration;
  listProviders(): ProviderConfiguration[];
  listMembers(): Member[];
}

type CatalogMember = Member & {
  references: MemberReferences;
  bindings: SessionBinding[];
  modelName?: string;
};
type CatalogProvider = ProviderConfiguration & { references: ProviderReferences };

interface ConfigurationCatalog {
  members: CatalogMember[];
  providers: CatalogProvider[];
}

export interface ConfigurationStore extends MemberCatalog {
  readCatalog<T>(select: (catalog: MemberCatalog) => T): T;
  catalog(scope?: { projectId?: string }): ConfigurationCatalog;
  rememberModelNames(provider: ProviderConfiguration, options: readonly ProviderOption[]): void;
  bindings(id: MemberId): SessionBinding[];
  memberReferences(id: MemberId): MemberReferences;
  providerReferences(id: ProviderId): ProviderReferences;
  createProvider(input: ProviderDraft): ProviderConfiguration;
  updateProvider(
    id: ProviderId,
    revision: number,
    edit: (current: ProviderConfiguration) => ProviderInput,
  ): ProviderConfiguration;
  deleteProvider(id: ProviderId, revision: number): void;
  getMember(id: MemberId): Member;
  createMember(input: MemberInput): Member;
  updateMember(id: MemberId, revision: number, edit: (current: Member) => MemberInput): Member;
  deleteMember(id: MemberId, revision: number): void;
  moveMember(id: MemberId, revision: number, direction: 'up' | 'down'): void;
  snapshot(id: MemberId): ConfigurationSnapshot;
}
