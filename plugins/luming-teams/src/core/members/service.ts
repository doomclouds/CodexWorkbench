import { parseMember, type Member, type MemberDraft } from '../../contracts/configuration.ts';
import type { ConfigurationStore } from '../ports/configuration.ts';
import { memberId } from '../projects/project.ts';
import { checkRevision } from '../revision.ts';

function editable({ id, revision, createdAt, updatedAt, ...input }: Member) {
  return input;
}

export function createMemberService(store: ConfigurationStore) {
  return {
    list: () => store.listMembers(),
    get: (id: string) => store.getMember(memberId(id)),
    catalog() {
      return store.readCatalog((catalog) => ({
        members: catalog.listMembers().map((member) => ({
          ...member,
          references: catalog.memberReferences(member.id),
          bindings: catalog.bindings(member.id),
        })),
        providers: catalog.listProviders().map((provider) => ({
          ...provider,
          references: catalog.providerReferences(provider.id),
        })),
      }));
    },
    candidates() {
      return store.readCatalog((catalog) => {
        const available = new Set(
          catalog
            .listProviders()
            .filter((provider) => provider.enabled)
            .map((provider) => provider.id),
        );

        return catalog
          .listMembers()
          .filter((member) => member.enabled && available.has(member.providerId))
          .map(({ id, name, avatar, description }) => ({ id, name, avatar, description }));
      });
    },
    create(input: MemberDraft) {
      return store.createMember(parseMember(input));
    },
    copy(id: string, name: string) {
      const input = editable(store.getMember(memberId(id)));

      return store.createMember(parseMember({ ...input, name }));
    },
    update(id: string, revision: number, changes: Partial<MemberDraft>) {
      return store.updateMember(memberId(id), checkRevision(revision), (current) =>
        parseMember({ ...editable(current), ...changes }),
      );
    },
    remove(id: string, revision: number) {
      store.deleteMember(memberId(id), checkRevision(revision));
    },
    move(id: string, revision: number, direction: 'up' | 'down') {
      if (direction !== 'up' && direction !== 'down') {
        throw new Error('Invalid move direction.');
      }

      store.moveMember(memberId(id), checkRevision(revision), direction);
    },
    references: (id: string) => store.memberReferences(memberId(id)),
    bindings: (id: string) => store.bindings(memberId(id)),
  };
}
