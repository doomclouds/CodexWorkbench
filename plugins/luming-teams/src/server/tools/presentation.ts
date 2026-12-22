import type { CardView, TimelineEvent } from '../../contracts/card.ts';
import { unresolvedCommunication } from '../../contracts/communication.ts';
import type { TaskEvent, TaskRecord, TaskStatus, TaskSummary } from '../../contracts/task.ts';

export function nextAction(status: TaskStatus) {
  switch (status) {
    case 'queued':
    case 'running':
      return 'wait';
    case 'submitted':
      return 'review';
    case 'accepted':
    case 'cancelled':
    case 'rejected':
    case 'failed':
    case 'interrupted':
      return 'stop';
  }
}

export function summary(row: TaskSummary) {
  const { id, ...fields } = row;
  return {
    taskId: id,
    ...fields,
    nextAction: row.status === 'submitted' ? 'get' : nextAction(row.status),
  };
}

export function timeline(events: TaskEvent[]): TimelineEvent[] {
  return events.map(({ sequence, kind, at, message }) => ({ sequence, kind, at, message }));
}

function cardProgress(task: TaskRecord, activity?: Pick<CardView, 'messages' | 'reportCount'>) {
  return {
    messages: activity?.messages,
    reportCount: activity?.reportCount,
    access: task.request.scope.access,
    deliverySummary: task.delivery?.summary ?? undefined,
    unresolvedCommunication:
      task.status === 'submitted' && task.delivery?.limitations.includes(unresolvedCommunication),
    communication: task.snapshot?.communication,
  };
}

export function card(
  task: TaskRecord,
  memberName?: string,
  avatar?: string,
  events?: TaskEvent[],
  activity?: Pick<CardView, 'messages' | 'reportCount'>,
) {
  const { review, snapshot } = task;
  return {
    taskId: task.id,
    memberId: task.request.memberId,
    title: task.request.title,
    revision: task.revision,
    status: task.status,
    phase: task.phase,
    progressMessage: task.progressMessage,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    memberName: snapshot?.memberName ?? memberName,
    avatar: snapshot?.memberAvatar ?? avatar,
    dispatched: task.dispatchStartedAt !== null,
    startedAt: task.startedAt ?? undefined,
    dispatchStartedAt: task.dispatchStartedAt ?? undefined,
    submittedAt: task.submittedAt ?? undefined,
    finishedAt: task.finishedAt ?? undefined,
    reasoningEffort: snapshot?.actualReasoningEffort ?? snapshot?.reasoningEffort ?? undefined,
    events: events && timeline(events),
    ...cardProgress(task, activity),
    modelId: snapshot?.actualModelId ?? undefined,
    modelName: snapshot?.actualModelName ?? undefined,
    errorMessage: task.errorMessage ?? undefined,
    review: review
      ? {
          summary: review.summary,
          passed: review.checks.filter((check) => check.result === 'passed').length,
          total: review.checks.length,
        }
      : undefined,
  };
}

export function detail(task: TaskRecord) {
  const {
    memberId,
    title,
    objective,
    instructions,
    scope,
    references,
    acceptanceCriteria,
    previousTaskId,
    relation,
  } = task.request;

  return {
    taskId: task.id,
    memberId,
    title,
    objective,
    instructions,
    scope,
    references,
    acceptanceCriteria,
    previousTaskId,
    relation,
    status: task.status,
    phase: task.phase,
    revision: task.revision,
    progressMessage: task.progressMessage,
    memberName: task.snapshot?.memberName,
    communication: task.snapshot?.communication,
    modelId: task.snapshot?.actualModelId,
    modelName: task.snapshot?.actualModelName,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    stopReason: task.stopReason,
    errorCode: task.errorCode,
    errorMessage: task.errorMessage,
    delivery: task.delivery,
    partialOutput: task.partialOutput,
    review: task.review,
    nextAction: nextAction(task.status),
  };
}
