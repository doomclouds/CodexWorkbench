import type {
  TaskOrigin,
  TaskPhase,
  TaskRecord,
  TaskRequest,
  TaskStatus,
} from '../../contracts/task.ts';
import type { TaskChange } from '../ports/tasks.ts';

const transitions: Partial<Record<TaskStatus, TaskStatus[]>> = {
  queued: ['running', 'cancelled', 'failed', 'interrupted'],
  running: ['submitted', 'cancelled', 'failed', 'interrupted'],
  submitted: ['accepted', 'rejected'],
};

export function initialTask(
  id: string,
  projectId: string,
  request: TaskRequest,
  origin: TaskOrigin,
): TaskRecord {
  const now = Date.now();

  return {
    id,
    projectId,
    request,
    origin,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    status: 'queued',
    phase: 'waiting_member',
    progressMessage: '等待成员',
    snapshot: null,
    providerId: null,
    sessionId: null,
    delivery: null,
    review: null,
    stopReason: null,
    errorCode: null,
    errorMessage: null,
    partialOutput: null,
    startedAt: null,
    dispatchStartedAt: null,
    cancelRequestedAt: null,
    submittedAt: null,
    reviewedAt: null,
    finishedAt: null,
  };
}

export function isActive(task: TaskRecord) {
  return task.status === 'queued' || task.status === 'running';
}

export function phaseChange(task: TaskRecord, phase: TaskPhase, message: string): TaskChange {
  if (!isActive(task)) {
    throw new Error('Inactive task cannot report progress.');
  }

  return change(task, task.status, phase, message);
}

function change(
  task: TaskRecord,
  status: TaskStatus,
  phase: TaskPhase,
  message: string,
): TaskChange {
  const { id, projectId, request, origin, createdAt, delivery, review, ...previous } = task;
  const now = Date.now();

  return {
    kind: status === previous.status ? phase : status,
    state: {
      ...previous,
      revision: previous.revision + 1,
      status,
      phase,
      progressMessage: message,
      updatedAt: now,
      finishedAt: transitions[status] ? null : now,
    },
  };
}

export function transition(
  task: TaskRecord,
  status: TaskStatus,
  phase: TaskPhase,
  message: string,
): TaskChange {
  if (!transitions[task.status]?.includes(status)) {
    throw new Error('Invalid task transition: ' + task.status + ' -> ' + status);
  }

  return change(task, status, phase, message);
}

export function stop(
  task: TaskRecord,
  status: 'failed' | 'interrupted',
  code: string,
  message: string,
) {
  const result = transition(task, status, 'finished', message);
  result.state.errorCode = code;
  result.state.errorMessage = message;

  return result;
}

export function requestCancellation(task: TaskRecord): TaskChange | null {
  if (
    task.status === 'cancelled' ||
    (task.status === 'running' && task.cancelRequestedAt !== null)
  ) {
    return null;
  }
  if (!isActive(task)) {
    throw new Error('Only queued or running tasks can be cancelled.');
  }

  const change =
    task.status === 'queued'
      ? transition(task, 'cancelled', 'finished', '已取消排队')
      : phaseChange(task, 'cancelling', '已请求取消');
  change.state.cancelRequestedAt = change.state.updatedAt;

  return change;
}
