import type {
  Member,
  MemberInput,
  ProviderConfiguration,
  ProviderInput,
} from '../../contracts/configuration.ts';
import type { MemberId, SessionBinding } from '../../contracts/identity.ts';

export interface ConfigurationSnapshot {
  readonly member: Member;
  readonly provider: ProviderConfiguration;
}

interface MemberCatalog {
  getProvider(): ProviderConfiguration;
  listMembers(): Member[];
}

export interface ConfigurationStore extends MemberCatalog {
  readCatalog<T>(select: (catalog: MemberCatalog) => T): T;
  updateProvider(input: ProviderInput, revision: number): ProviderConfiguration;
  getMember(id: MemberId): Member;
  createMember(input: MemberInput): Member;
  updateMember(id: MemberId, revision: number, edit: (current: Member) => MemberInput): Member;
  deleteMember(id: MemberId, revision: number): void;
  bindings(id: MemberId): SessionBinding[];
  snapshot(id: MemberId): ConfigurationSnapshot;
}
