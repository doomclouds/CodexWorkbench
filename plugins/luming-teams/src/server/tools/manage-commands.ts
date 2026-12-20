import type { Catalog, HistoryDetail, ParsedCommand } from '../../contracts/admin.ts';
import type {
  Member,
  ProviderConfiguration,
  ProviderDraft,
  ProviderInput,
  ProviderReferences,
} from '../../contracts/configuration.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import { timeline } from './presentation.ts';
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
    update(id: string, revision: number, changes: Partial<ProviderInput>): ProviderConfiguration;
    remove(id: string, revision: number): void;
    references(id: string): ProviderReferences;
    testConnection(
      id: string,
    ): Promise<{ protocolVersion: number; canResume: boolean; canClose: boolean }>;
    discoverOptions(id: string, modelId?: string): Promise<readonly ProviderOption[]>;
  };
  projectNames(ids: Set<string>, currentId?: string): ReadonlyMap<string, string>;
}

function catalog(admin: Administration, project?: Project): Catalog {
  const { members, providers } = admin.members.catalog({ projectId: project?.id });
  const ids = new Set<string>(
    members.flatMap((member) => member.bindings.map(({ key }) => key.projectId)),
  );

  if (project) {
    ids.add(project.id);
  }
  const names = admin.projectNames(ids, project?.id);

  return {
    projectName: project ? names.get(project.id)! : null,
    providers,
    members: members.map(({ bindings, ...member }) => ({
      ...member,
      projects: bindings.map(({ key }) => ({
        name: names.get(key.projectId)!,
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

function historyDetail(tasks: Project['tasks'], taskId: string): HistoryDetail {
  const task = tasks.get(taskId);
  const { projectId, origin, sessionId, providerId, snapshot, ...record } = task;

  return {
    ...record,
    events: timeline(
      tasks.recentEvents(taskId, 100).filter((event) => event.sequence <= task.revision),
    ),
    memberName: snapshot?.memberName,
    modelId: snapshot?.actualModelId ?? snapshot?.modelId,
    modelName: snapshot?.actualModelName ?? undefined,
    reasoningEffort: snapshot?.actualReasoningEffort ?? snapshot?.reasoningEffort ?? undefined,
  };
}

export function executeAdmin(
  admin: Administration,
  command: Extract<
    ParsedCommand,
    { action: 'createMember' | 'updateMember' | 'createProvider' | 'updateProvider' }
  >,
): Member | ProviderConfiguration;
export function executeAdmin(
  admin: Administration,
  command: Extract<ParsedCommand, { action: 'deleteMember' | 'deleteProvider' }>,
): null;
export function executeAdmin(
  admin: Administration,
  command: ParsedCommand,
  project?: Project,
): unknown;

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
      return provider.update(command.providerId, command.expectedRevision, command.changes);
    case 'deleteProvider':
      provider.remove(command.providerId, command.expectedRevision);
      return null;
    case 'testConnection':
      return provider.testConnection(command.providerId);
    case 'discoverOptions':
      return provider.discoverOptions(command.providerId, command.modelId);
    case 'history': {
      const { memberId, after, limit, status } = command;
      const rows = scopedTasks(project).list({ memberId, after, limit: limit + 1, status });
      return { items: rows.slice(0, limit), hasMore: rows.length > limit };
    }
    case 'detail':
      return historyDetail(scopedTasks(project), command.taskId);
  }
}
