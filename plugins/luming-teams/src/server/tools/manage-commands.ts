import type { Catalog, HistoryDetail, ParsedCommand } from '../../contracts/admin.ts';
import type {
  ProviderConfiguration,
  ProviderDraft,
  ProviderInput,
  ProviderReferences,
} from '../../contracts/configuration.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import type { TaskRecord } from '../../contracts/task.ts';
import type { createMemberService } from '../../core/members/service.ts';
import { TeamError, type Project } from '../context.ts';

export interface Administration {
  members: Pick<
    ReturnType<typeof createMemberService>,
    'get' | 'catalog' | 'create' | 'update' | 'move' | 'remove' | 'references'
  >;
  provider: {
    get(id: string): ProviderConfiguration;
    create(input: ProviderDraft): ProviderConfiguration;
    update(revision: number, changes: Partial<ProviderInput>, id: string): ProviderConfiguration;
    remove(id: string, revision: number): void;
    references(id: string): ProviderReferences;
    testConnection(
      id: string,
    ): Promise<{ protocolVersion: number; canResume: boolean; canClose: boolean }>;
    discoverOptions(modelId: string | undefined, id: string): Promise<readonly ProviderOption[]>;
  };
  projectName(id: string): string;
}

function catalog(admin: Administration, project?: Project): Catalog {
  const { members, providers } = admin.members.catalog();

  return {
    projectName: project ? admin.projectName(project.id) : null,
    providers,
    members: members.map(({ bindings, ...member }) => ({
      ...member,
      projects: bindings.map(({ key }) => ({
        name: admin.projectName(key.projectId),
        current: key.projectId === project?.id,
      })),
    })),
  };
}

function scopedTasks(project?: Project) {
  if (!project) {
    throw new TeamError('当前对话没有可核实的项目，无法读取任务历史。');
  }

  return project.tasks;
}

function historyDetail(task: TaskRecord): HistoryDetail {
  const { projectId, origin, sessionId, providerId, snapshot, ...record } = task;

  return {
    ...record,
    memberName: snapshot?.memberName,
    modelId: snapshot?.actualModelId ?? snapshot?.modelId,
    reasoningEffort: snapshot?.actualReasoningEffort ?? snapshot?.reasoningEffort ?? undefined,
  };
}

export function executeAdmin(admin: Administration, command: ParsedCommand, project?: Project) {
  const { members, provider } = admin;
  switch (command.action) {
    case 'catalog':
      return catalog(admin, project);
    case 'createMember':
      return members.create(command.input);
    case 'updateMember':
      return members.update(command.memberId, command.expectedRevision, command.changes);
    case 'moveMember':
      members.move(command.memberId, command.expectedRevision, command.direction);
      return null;
    case 'deleteMember':
      members.remove(command.memberId, command.expectedRevision);
      return null;
    case 'createProvider':
      return provider.create(command.input);
    case 'updateProvider':
      return provider.update(command.expectedRevision, command.changes, command.providerId);
    case 'deleteProvider':
      provider.remove(command.providerId, command.expectedRevision);
      return null;
    case 'testConnection':
      return provider.testConnection(command.providerId);
    case 'discoverOptions':
      return provider.discoverOptions(command.modelId, command.providerId);
    case 'history': {
      const { memberId, offset, limit, status } = command;
      const rows = scopedTasks(project).list({ memberId, offset, limit: limit + 1, status });
      return { items: rows.slice(0, limit), hasMore: rows.length > limit };
    }
    case 'detail':
      return historyDetail(scopedTasks(project).get(command.taskId));
  }
}
