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

export interface ConfigurationSnapshot {
  readonly member: Member;
  readonly provider: ProviderConfiguration;
}

interface MemberCatalog {
  getProvider(id?: ProviderId): ProviderConfiguration;
  listProviders(): ProviderConfiguration[];
  listMembers(): Member[];
  bindings(id: MemberId): SessionBinding[];
  memberReferences(id: MemberId): MemberReferences;
  providerReferences(id: ProviderId): ProviderReferences;
}

export interface ConfigurationStore extends MemberCatalog {
  readCatalog<T>(select: (catalog: MemberCatalog) => T): T;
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
