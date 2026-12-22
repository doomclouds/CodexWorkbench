import type {
  MemberChannel,
  MemberExchange,
  MessageInput,
  TaskMessage,
} from '../../contracts/communication.ts';
import type { TaskRecord } from '../../contracts/task.ts';
import type { TaskStore } from '../ports/tasks.ts';
import { isActive } from './lifecycle.ts';

function pause(deadline: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, Math.min(150, Math.max(0, deadline - Date.now())));
  });
}

export function taskChannel(
  store: TaskStore,
  id: string,
  signal: AbortSignal,
  newId: () => string,
) {
  let available = false;

  async function exchange({ message, acknowledge = [], waitMs = 0 }: MemberExchange) {
    signal.throwIfAborted();
    if (!available) {
      throw new Error('Task messaging unavailable.');
    }

    const initial = store.exchangeMessages(id, acknowledge, message);
    const deadline = Date.now() + waitMs;
    let { recorded, revision, messages } = initial;
    while (recorded?.status !== 'replied' && !messages.length && Date.now() < deadline) {
      await pause(deadline);
      signal.throwIfAborted();
      const current = store.progress(id);
      if (current.phase !== 'cancelling' && current.revision !== revision) {
        ({ recorded, revision, messages } = store.exchangeMessages(id, [], message));
      }
    }

    return {
      recorded: recorded?.sequence,
      messages,
      pending: recorded?.kind === 'question' && recorded.status !== 'replied',
    };
  }

  const channel: MemberChannel = {
    signal,
    exchange,
    setAvailable(ready) {
      available = ready;
    },
    reportPlan(text) {
      if (!signal.aborted) {
        store.sendMessage(id, 'member', {
          kind: 'report',
          requestId: newId(),
          stage: '执行计划',
          text,
        });
      }
    },
  };

  return { channel, available: () => available };
}

type Target = { taskId: string; afterSequence: number };

export function taskCommunication(
  store: TaskStore,
  threadId: string | undefined,
  get: (id: string) => TaskRecord,
  recover: (ids: string[]) => void,
) {
  function sendMessage(taskId: string, input: MessageInput) {
    if (!threadId || get(taskId).origin.threadId !== threadId) {
      throw new Error('Task message thread mismatch.');
    }
    if (input.kind === 'report' || input.stage !== undefined || input.next !== undefined) {
      throw new Error('Only a member can report progress.');
    }

    return store.sendMessage(taskId, 'leader', input);
  }

  function messagePage(taskId: string, afterSequence: number, limit = 20) {
    const rows: TaskMessage[] = store.messages(taskId, afterSequence, limit + 1);
    const page = rows.slice(0, limit);

    return {
      messages: page,
      nextSequence: page.at(-1)?.sequence ?? afterSequence,
      hasMore: rows.length > page.length,
    };
  }

  function read({ taskId, afterSequence }: Target) {
    return { task: get(taskId), ...messagePage(taskId, afterSequence) };
  }

  async function waitForUpdates(targets: readonly Target[], timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    const ids = targets.map(({ taskId }) => taskId);
    let updates = targets.map(read);
    const cancelling = updates.map(({ task }) => task.cancelRequestedAt !== null);
    while (
      updates.every(
        ({ task, messages }, index) =>
          isActive(task) &&
          !messages.length &&
          (cancelling[index] || task.cancelRequestedAt === null),
      ) &&
      Date.now() < deadline
    ) {
      recover(ids);
      await pause(deadline);
      const changes = store.progressBatch(
        ids,
        updates.map(({ task }) => task.revision),
        0,
      );
      updates = updates.map((current, index) =>
        changes[index]!.progress.revision === current.task.revision
          ? current
          : read(targets[index]!),
      );
    }

    return updates;
  }

  return { sendMessage, messagePage, waitForUpdates };
}
