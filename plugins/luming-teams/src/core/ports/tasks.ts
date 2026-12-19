import type { Member, ProviderConfiguration } from '../../contracts/configuration.ts';
import type { SessionBinding } from '../../contracts/identity.ts';
import type { ProviderOption, ProviderReply } from '../../contracts/provider.ts';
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
  start(member: Member, provider: ProviderConfiguration): void;
  configuring(binding: SessionBinding): void;
  dispatch(options: readonly ProviderOption[]): void;
  completed(reply: ProviderReply): void;
}

export interface TaskRuntime {
  newId(): string;
  acquire(id: string): (() => void) | undefined;
  run(memberId: string, text: string, observer: ExecutionObserver): Promise<void>;
}

export interface TaskFilter {
  memberId?: string;
  status?: TaskStatus;
  after?: TaskCursor;
  limit: number;
  offset: number;
}

export interface TaskChange {
  state: TaskState;
  kind: string;
  delivery?: TaskDelivery;
  review?: TaskReview;
}

export interface TaskStore {
  create(
    initial: TaskRecord,
    beforeInsert: (parent: TaskRecord | undefined) => void,
    requireEnabled?: boolean,
  ): { task: TaskRecord; created: boolean; memberName: string; memberAvatar: string };
  change(id: string, decide: (task: TaskRecord) => TaskChange | null): TaskRecord;
  get(id: string): TaskRecord;
  progress(id: string): TaskSummary;
  list(filter: TaskFilter): TaskSummary[];
  events(id: string, afterSequence: number): TaskEvent[];
  active(): string[];
}
