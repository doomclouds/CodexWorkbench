import type {
  Member,
  PermissionMode,
  ProviderConfiguration,
} from '../../contracts/configuration.ts';
import type { SessionBinding } from '../../contracts/identity.ts';
import type { MemberChannel, MessageInput, TaskMessage } from '../../contracts/communication.ts';
import type { ProviderOption, ProviderReply } from '../../contracts/provider.ts';
import type { TaskGroup } from '../../contracts/task-groups.ts';
import type { PromptControls, SessionOpenObserver } from './provider.ts';
import type {
  TaskCursor,
  TaskDelivery,
  TaskEvent,
  TaskRecord,
  TaskReview,
  TaskState,
  TaskStatus,
  TaskSummary,
} from '../../contracts/task.ts';

export interface ExecutionObserver extends PromptControls, SessionOpenObserver {
  readonly channel: MemberChannel;
  start(member: Member, provider: ProviderConfiguration): void;
  configuring(binding: SessionBinding): void;
  dispatch(options: readonly ProviderOption[]): void;
  completed(reply: ProviderReply): void;
}

export interface TaskRuntime {
  newId(): string;
  acquire(id: string): (() => void) | undefined;
  run(
    memberId: string,
    text: string,
    observer: ExecutionObserver,
    access: PermissionMode,
  ): Promise<void>;
}

export interface TaskFilter {
  memberId?: string;
  status?: TaskStatus;
  after?: TaskCursor;
  limit: number;
  offset: number;
}

export interface TaskGroupFilter {
  groupId?: string;
  status?: TaskStatus;
  after?: TaskCursor;
  query?: string;
  limit: number;
}

export interface TaskChange {
  state: TaskState;
  kind: string;
  delivery?: TaskDelivery;
  review?: TaskReview;
}

export interface CreatedTask {
  task: TaskRecord;
  created: boolean;
  memberName: string;
  memberAvatar: string;
}

export interface TaskActivity {
  task: TaskRecord;
  events: TaskEvent[];
  messages?: TaskMessage[];
  reportCount?: number;
}

export interface TaskProgress {
  progress: TaskSummary;
  activity?: TaskActivity;
}

export interface TaskStore {
  sendMessage(id: string, sender: TaskMessage['sender'], input: MessageInput): TaskMessage;
  messages(id: string, afterSequence: number, limit: number): TaskMessage[];
  exchangeMessages(
    id: string,
    acknowledge: readonly number[],
    message?: MessageInput,
  ): {
    recorded?: TaskMessage;
    messages: TaskMessage[];
    revision: number;
  };
  createGroup(
    initial: TaskRecord[],
    beforeInsert: (task: TaskRecord, parent: TaskRecord | undefined) => void,
    requireEnabled: boolean,
    title?: string,
  ): CreatedTask[];
  create(
    initial: TaskRecord,
    beforeInsert: (parent: TaskRecord | undefined) => void,
    requireEnabled?: boolean,
  ): CreatedTask;
  change(id: string, decide: (task: TaskRecord) => TaskChange | null): TaskRecord;
  get(id: string): TaskRecord;
  progress(id: string): TaskSummary;
  matchesCard(threadId: string, ids: readonly string[], memberId?: string): boolean;
  progressBatch(
    ids: readonly string[],
    afterRevisions: readonly (number | undefined)[],
    eventLimit: number,
  ): TaskProgress[];
  activity(id: string, eventLimit: number): TaskActivity;
  list(filter: TaskFilter): TaskSummary[];
  groups(filter: TaskGroupFilter): TaskGroup[];
  events(id: string, afterSequence: number): TaskEvent[];
  recentEvents(id: string, limit: number, revision?: number): TaskEvent[];
  active(): string[];
}
