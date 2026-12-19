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
    candidates() {
      return store.readCatalog((catalog) => {
        const provider = catalog.getProvider();
        if (!provider.enabled) {
          return [];
        }

        return catalog
          .listMembers()
          .filter((member) => member.enabled && member.providerId === provider.id)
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
    bindings: (id: string) => store.bindings(memberId(id)),
    unregistered() {
      return store.readCatalog((catalog) => {
        const registered = new Set(catalog.listMembers().map((member) => member.id));

        return catalog.bindings().filter((binding) => !registered.has(binding.key.memberId));
      });
    },
    adopt(id: string, input: MemberDraft) {
      return store.adoptMember(memberId(id), parseMember(input));
    },
  };
}
