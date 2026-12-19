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

export interface ConfigurationStore {
  getProvider(): ProviderConfiguration;
  updateProvider(input: ProviderInput, revision: number): ProviderConfiguration;
  listMembers(): Member[];
  getMember(id: MemberId): Member;
  createMember(input: MemberInput): Member;
  adoptMember(id: MemberId, input: MemberInput): Member;
  updateMember(id: MemberId, input: MemberInput, revision: number): Member;
  deleteMember(id: MemberId, revision: number): void;
  bindings(id?: MemberId): SessionBinding[];
  snapshot(id: MemberId): ConfigurationSnapshot;
}
