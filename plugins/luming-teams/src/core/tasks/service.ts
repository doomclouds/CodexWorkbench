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
import type { TaskFilter, TaskGroupFilter, TaskRuntime, TaskStore } from '../ports/tasks.ts';
import { memberId } from '../projects/project.ts';
import { executeTask } from './execution.ts';
import { initialTask, isActive, requestCancellation, stop } from './lifecycle.ts';
import { reviewTask } from './review.ts';
import { taskCommunication } from './communication.ts';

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

function recover(
  store: TaskStore,
  runtime: TaskRuntime,
  ids = store.active(),
  writeFaults?: Map<string, unknown>,
) {
  for (const id of ids) {
    const release = runtime.acquire(id);
    if (!release) {
      continue;
    }

    try {
      store.change(id, (task) => {
        if (!isActive(task)) {
          return null;
        }

        return writeFaults?.has(id)
          ? stop(task, 'interrupted', 'recording_failed', '执行结果未能保存，请核对现场')
          : stop(task, 'interrupted', 'owner_lost', '执行进程已退出，请核对现场');
      });
      writeFaults?.delete(id);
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

  function start(inputs: TaskInput[], requireEnabled: boolean, title?: string) {
    const requests = inputs.map(parseRequest);
    for (const field of ['requestId', 'memberId'] as const) {
      if (new Set(requests.map((item) => item[field])).size !== requests.length) {
        throw new Error('Duplicate group ' + field);
      }
    }

    const initial = requests.map((request) => {
      validate(request);
      return initialTask(runtime.newId(), projectId, request, origin);
    });
    const locks = new Map<string, () => void>();
    try {
      const records = store.createGroup(
        initial,
        ({ id, request }, parent) => {
          checkParent(request, parent);
          const release = runtime.acquire(id);
          if (!release) {
            throw new Error('Could not acquire task ownership.');
          }

          locks.set(id, release);
        },
        requireEnabled,
        title,
      );

      for (const { task } of records) {
        const release = locks.get(task.id);
        if (release) {
          schedule(task, release);
          locks.delete(task.id);
        }
      }
      return records;
    } finally {
      for (const release of locks.values()) {
        release();
      }
    }
  }

  function recoverWriteFaults(ids = [...faults.keys()]) {
    recover(
      store,
      runtime,
      ids.filter((id) => faults.has(id) && !jobs.has(id)),
      faults,
    );
  }

  function get(id: string) {
    recoverWriteFaults([id]);
    return store.get(id);
  }

  async function wait(id: string, timeoutMs = 15000) {
    const deadline = Date.now() + bounded(timeoutMs, 2147483647);
    let task = get(id);
    while (isActive(task) && Date.now() < deadline) {
      if (!jobs.has(id)) {
        recover(store, runtime, [id], faults);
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

    recoverWriteFaults();

    return store.list({
      ...filter,
      limit: bounded(filter.limit ?? 50, 100),
      offset: bounded(filter.offset ?? 0, Number.MAX_SAFE_INTEGER),
    });
  }

  function groups(filter: TaskGroupFilter) {
    if (filter.status !== undefined && !statuses.includes(filter.status)) {
      throw new Error('Invalid task status.');
    }
    if (!bounded(filter.limit, 51)) {
      throw new Error('Invalid task query range.');
    }

    recoverWriteFaults();

    return store.groups(filter);
  }

  function progressBatch(
    ids: string[],
    afterRevisions: (number | undefined)[],
    eventLimit: number,
  ) {
    const size = bounded(eventLimit, 100);
    recoverWriteFaults(ids);

    return store.progressBatch(ids, afterRevisions, size);
  }

  return {
    ...taskCommunication(store, origin.threadId, get, (ids) =>
      recover(
        store,
        runtime,
        ids.filter((id) => !jobs.has(id)),
        faults,
      ),
    ),
    start: (input: TaskInput) => start([input], false)[0]!.task,
    startGroup(inputs: TaskInput[], title: string) {
      const validText = typeof title === 'string' && title.isWellFormed() && !title.includes('\0');

      if (!validText || !title.trim()) {
        throw new Error('Invalid task group title.');
      }

      return start(inputs, true, title);
    },
    startSelected(input: TaskInput) {
      const { task, memberName, memberAvatar } = start([input], true)[0]!;

      return { task, memberName, memberAvatar };
    },
    get,
    wait,
    list,
    groups,
    cancel: (id: string) => store.change(id, requestCancellation),
    progress(id: string) {
      recoverWriteFaults([id]);
      return store.progress(id);
    },
    progressBatch,
    restoreCard(
      ids: string[],
      afterRevisions: (number | undefined)[],
      eventLimit: number,
      memberId?: string,
    ) {
      if (!origin.threadId || !store.matchesCard(origin.threadId, ids, memberId)) {
        throw new Error('Task card does not match this thread.');
      }

      return progressBatch(ids, afterRevisions, eventLimit);
    },
    activity(id: string, eventLimit: number) {
      const size = bounded(eventLimit, 100);
      recoverWriteFaults([id]);
      return store.activity(id, size);
    },
    events(id: string, afterSequence = 0) {
      const sequence = bounded(afterSequence, Number.MAX_SAFE_INTEGER);
      recoverWriteFaults([id]);
      return store.events(id, sequence);
    },
    recentEvents(id: string, limit: number, revision?: number) {
      const size = bounded(limit, 100);
      recoverWriteFaults([id]);
      return store.recentEvents(id, size, revision);
    },
    review: (id: string, input: ReviewInput) =>
      store.change(id, (task) => reviewTask(task, input, origin)),
    recover: () => recover(store, runtime, store.active(), faults),
    async drain() {
      await Promise.all(jobs.values());
    },
  };
}
