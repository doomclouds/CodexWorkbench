import type {
  Catalog,
  CredentialResult,
  HistoryDetail,
  ParsedCommand,
} from '../../contracts/admin.ts';
import type {
  Member,
  ProviderConfiguration,
  ProviderDraft,
  ProviderInput,
  ProviderReferences,
} from '../../contracts/configuration.ts';
import type { DiscoverySnapshot } from '../../contracts/provider-state.ts';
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
    maintain(id: string, expectedRevision: number): Promise<void>;
    credential(
      action: 'providerCredentialStatus' | 'setProviderCredential' | 'deleteProviderCredential',
      id: string,
      expectedRevision: number,
    ): Promise<CredentialResult>;
    testConnection(
      id: string,
      expectedRevision: number,
    ): Promise<{ protocolVersion: number; canResume: boolean; canClose: boolean }>;
    discoverSnapshot(
      id: string,
      modelId: string | undefined,
      expectedRevision: number,
    ): Promise<DiscoverySnapshot>;
  };
  projectName(id: string): string;
}

function catalog(admin: Administration, project?: Project): Catalog {
  const { members, providers } = admin.members.catalog({ projectId: project?.id });

  return {
    projectName: project ? admin.projectName(project.id) : null,
    providers,
    members,
  };
}

function scopedTasks(project?: Project) {
  if (!project) {
    throw new TeamError('当前对话没有可核实的项目，无法读取任务历史。');
  }

  return project.tasks;
}

function historyDetail(tasks: Project['tasks'], taskId: string): HistoryDetail {
  const { task, events, messages } = tasks.activity(taskId, 100);
  const { projectId, origin, sessionId, providerId, snapshot, ...record } = task;

  return {
    ...record,
    events: timeline(events),
    messages,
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
    case 'maintainProvider':
      return provider.maintain(command.providerId, command.expectedRevision).then(() => null);
    case 'providerCredentialStatus':
    case 'setProviderCredential':
    case 'deleteProviderCredential':
      return provider.credential(command.action, command.providerId, command.expectedRevision);
    case 'testConnection':
      return provider.testConnection(command.providerId, command.expectedRevision);
    case 'discoverOptions':
      return provider.discoverSnapshot(
        command.providerId,
        command.modelId,
        command.expectedRevision,
      );
    case 'groups': {
      const { limit, query, status, after, groupId } = command;
      const rows = scopedTasks(project).groups({ limit: limit + 1, query, status, after, groupId });
      return { items: rows.slice(0, limit), hasMore: rows.length > limit };
    }
    case 'detail':
      return historyDetail(scopedTasks(project), command.taskId);
  }
}
