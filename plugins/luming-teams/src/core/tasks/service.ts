import {
  parseOrigin,
  parseRequest,
  statuses,
  type TaskInput,
  type TaskRequest,
  type TaskOrigin,
  type TaskRecord,
  type ReviewInput,
} from '../../contracts/task.ts';
import type { TaskFilter, TaskRuntime, TaskStore } from '../ports/tasks.ts';
import { memberId } from '../projects/project.ts';
import { executeTask } from './execution.ts';
import { initialTask, isActive, requestCancellation, stop } from './lifecycle.ts';
import { reviewTask } from './review.ts';

function validate(request: TaskRequest) {
  const ids = request.acceptanceCriteria.map((item) => item.id);
  if (ids.length !== new Set(ids).size) {
    throw new Error('Duplicate acceptance criterion ID.');
  }
  if ((request.previousTaskId === null) !== (request.relation === null)) {
    throw new Error('A related task needs both a parent and a relation.');
  }

  const paths = [...request.scope.paths, ...request.references.map((item) => item.path)];
  for (const path of paths) {
    if (/^(?:[a-zA-Z]:|[\\/])/u.test(path) || path.split(/[\\/]/u).includes('..')) {
      throw new Error('Expected project-relative references and scope.');
    }
  }
}

function checkParent(request: TaskRequest, parent?: TaskRecord) {
  if (!request.relation) {
    return;
  }
  if (!parent || parent.request.memberId !== request.memberId) {
    throw new Error('Expected a previous task for this member in this project.');
  }

  const allowed =
    request.relation === 'rework' ? ['rejected'] : ['failed', 'cancelled', 'interrupted'];

  if (!allowed.includes(parent.status)) {
    throw new Error('Previous task is not eligible for this relation.');
  }
}

function recover(store: TaskStore, runtime: TaskRuntime, ids = store.active()) {
  for (const id of ids) {
    const release = runtime.acquire(id);
    if (!release) {
      continue;
    }

    try {
      store.change(id, (task) =>
        isActive(task)
          ? stop(task, 'interrupted', 'owner_lost', '执行进程已退出，请核对现场')
          : null,
      );
    } finally {
      release();
    }
  }
}

function bounded(value: number, maximum: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error('Invalid task query range.');
  }

  return value;
}

export function createTaskService(
  projectId: string,
  store: TaskStore,
  runtime: TaskRuntime,
  source: TaskOrigin,
) {
  const origin = parseOrigin(source);
  const jobs = new Map<string, Promise<void>>();
  const faults = new Map<string, unknown>();
  recover(store, runtime);

  function schedule({ id, request }: TaskRecord, release: () => void) {
    const job = executeTask(store, runtime, id, request)
      .finally(release)
      .catch((error: unknown) => {
        faults.set(id, error);
      })
      .finally(() => {
        jobs.delete(id);
      });
    jobs.set(id, job);
  }

  function start(input: TaskInput, requireEnabled: boolean) {
    const request = parseRequest(input);
    validate(request);
    const id = runtime.newId();
    let release: (() => void) | undefined;
    try {
      const initial = initialTask(id, projectId, request, origin);
      const result = store.create(
        initial,
        (parent) => {
          checkParent(request, parent);
          release = runtime.acquire(id);
          if (!release) {
            throw new Error('Could not acquire task ownership.');
          }
        },
        requireEnabled,
      );

      if (release) {
        schedule(result.task, release);
        release = undefined;
      }

      return result;
    } finally {
      release?.();
    }
  }

  function get(id: string) {
    const task = store.get(id);
    if (isActive(task) && faults.has(id)) {
      throw new Error('Task execution could not be recorded.', { cause: faults.get(id) });
    }

    return task;
  }

  async function wait(id: string, timeoutMs = 15000) {
    const deadline = Date.now() + bounded(timeoutMs, 2147483647);
    let task = get(id);
    while (isActive(task) && Date.now() < deadline) {
      if (!jobs.has(id)) {
        recover(store, runtime, [id]);
      }
      const duration = Math.min(100, deadline - Date.now());
      await new Promise<void>((resolve) => {
        setTimeout(resolve, duration);
      });
      task = get(id);
    }

    return task;
  }

  function list(filter: Partial<TaskFilter> = {}) {
    if (filter.memberId !== undefined) {
      memberId(filter.memberId);
    }
    if (filter.status !== undefined && !statuses.includes(filter.status)) {
      throw new Error('Invalid task status.');
    }

    return store.list({
      ...filter,
      limit: bounded(filter.limit ?? 50, 100),
      offset: bounded(filter.offset ?? 0, Number.MAX_SAFE_INTEGER),
    });
  }

  return {
    start: (input: TaskInput) => start(input, false).task,
    startSelected(input: TaskInput) {
      const { task, memberName, memberAvatar } = start(input, true);

      return { task, memberName, memberAvatar };
    },
    get,
    wait,
    list,
    cancel: (id: string) => store.change(id, requestCancellation),
    progress: (id: string) => store.progress(id),
    events: (id: string, afterSequence = 0) =>
      store.events(id, bounded(afterSequence, Number.MAX_SAFE_INTEGER)),
    review: (id: string, input: ReviewInput) =>
      store.change(id, (task) => reviewTask(task, input, origin)),
    recover: () => recover(store, runtime),
    async drain() {
      await Promise.all(jobs.values());
    },
  };
}
