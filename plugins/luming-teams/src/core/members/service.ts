import { parseMember, type Member, type MemberDraft } from '../../contracts/configuration.ts';
import type { ConfigurationStore } from '../ports/configuration.ts';
import { canWrite } from '../../contracts/permissions.ts';
import { isAccountModel } from '../../contracts/dsh.ts';
import { memberId } from '../projects/project.ts';
import { checkRevision } from '../revision.ts';

function editable({ id, revision, createdAt, updatedAt, ...input }: Member) {
  return input;
}

export function createMemberService(store: ConfigurationStore) {
  return {
    list: () => store.listMembers(),
    get: (id: string) => store.getMember(memberId(id)),
    catalog: (scope?: { projectId?: string }) => store.catalog(scope),
    candidates() {
      return store.readCatalog((catalog) => {
        const available = new Map(
          catalog
            .listProviders()
            .filter((provider) => provider.enabled)
            .map((provider) => [provider.id, provider]),
        );

        return catalog
          .listMembers()
          .filter((member) => {
            const provider = available.get(member.providerId);
            if (!member.enabled || !provider) {
              return false;
            }

            return provider.kind !== 'deepseek-harness' || !isAccountModel(member.modelId);
          })
          .map((member) => {
            const { id, name, avatar, description } = member;
            const provider = available.get(member.providerId)!;
            return {
              id,
              name,
              avatar,
              description,
              ...(canWrite(provider, member) && { permissionMode: 'workspace-write' as const }),
            };
          });
      });
    },
    create(input: MemberDraft) {
      return store.createMember(parseMember(input));
    },
    copy(id: string, name: string) {
      const input = editable(store.getMember(memberId(id)));

      return store.createMember(parseMember({ ...input, name, permissionMode: undefined }));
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
