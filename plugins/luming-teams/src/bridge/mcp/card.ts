import { App } from '@modelcontextprotocol/ext-apps';
import { cardSchema, groupSchema, groupUpdates, type CardView } from '../../contracts/card.ts';
import { teamsVersion } from '../../contracts/version.ts';
import { createThemeSync } from './theme.ts';

export type Connection = 'waiting' | 'connected' | 'unavailable';

export interface CardState {
  task?: CardView;
  group?: { title: string; tasks: CardView[] };
  connection: Connection;
}

export function isFinal(task: CardView) {
  return !['queued', 'running', 'submitted'].includes(task.status);
}

export function cardRoot(): HTMLElement {
  const root = document.getElementById('root');
  if (!root) {
    throw new Error('Missing task card root');
  }

  return root;
}

export function connectTaskCard(onState: (state: CardState) => void) {
  const app = new App({ name: 'Luming Teams', version: teamsVersion }, {});
  let state: CardState = { connection: 'waiting' };
  let token: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  let disposed = false;
  const applyContext = createThemeSync('card');

  function publish(next: CardState) {
    if (!disposed) {
      state = next;
      onState(state);
    }
  }

  function schedule() {
    clearTimeout(timer);
    const tasks = state.group?.tasks ?? (state.task ? [state.task] : []);
    if (disposed || tasks.every(isFinal)) {
      return;
    }
    if (document.hidden || pending) {
      return;
    }

    const active = tasks.some((task) => task.status === 'queued' || task.status === 'running');
    const intervals = { waiting: 0, connected: active ? 1000 : 3000, unavailable: 5000 };
    timer = setTimeout(() => {
      refresh().catch(markUnavailable).finally(schedule);
    }, intervals[state.connection]);
  }

  function markUnavailable() {
    publish({ ...state, connection: 'unavailable' });
  }

  function merge(current: CardView, view: CardView): CardView {
    if (view.taskId !== current.taskId || view.memberId !== current.memberId) {
      throw new Error('Unrelated task or member result');
    }
    if (view.revision <= current.revision || isFinal(current)) {
      return current;
    }

    const modelId = view.modelId ?? current.modelId;
    return {
      ...view,
      memberName: view.memberName ?? current.memberName,
      avatar: view.avatar ?? current.avatar,
      modelId,
      modelName: view.modelName ?? (modelId === current.modelId ? current.modelName : undefined),
      dispatched: view.dispatched ?? current.dispatched,
    };
  }

  async function refresh() {
    const { task, group } = state;
    if (disposed) {
      return;
    }
    if (document.hidden || pending) {
      return;
    }

    const request = group
      ? {
          name: 'team_group_progress',
          arguments: {
            groupToken: token,
            taskIds: group.tasks.map((item) => item.taskId),
            afterRevisions: group.tasks.map((item) => item.revision),
          },
        }
      : task && {
          name: 'team_progress',
          arguments: {
            taskId: task.taskId,
            memberId: task.memberId,
            cardToken: token,
            afterRevision: task.revision,
          },
        };

    if (!request) {
      return;
    }

    pending = new AbortController();
    try {
      const result = await app.callServerTool(request, {
        signal: pending.signal,
        timeout: 10000,
        resetTimeoutOnProgress: false,
      });

      if (result.isError) {
        throw new Error('Task progress unavailable');
      }

      if (group) {
        const { updates } = groupUpdates.parse(result.structuredContent);
        const byId = new Map(updates.map((item) => [item.taskId, item]));
        const tasks = group.tasks.map((item) => {
          const update = byId.get(item.taskId);
          byId.delete(item.taskId);
          return update ? merge(item, update) : item;
        });

        if (byId.size || new Set(updates.map((item) => item.taskId)).size !== updates.length) {
          throw new Error('Unexpected group task');
        }

        publish({ group: { title: group.title, tasks }, connection: 'connected' });
      } else if (task) {
        publish({
          task: merge(task, cardSchema.parse(result.structuredContent)),
          connection: 'connected',
        });
      }
    } finally {
      pending = undefined;
    }
  }

  function close() {
    disposed = true;
    clearTimeout(timer);
    pending?.abort();
    document.removeEventListener('visibilitychange', schedule);
  }

  app.addEventListener('toolresult', (result) => {
    if (disposed || state.task || state.group) {
      return;
    }

    const group = groupSchema.safeParse(result.structuredContent);
    const single = cardSchema.safeParse(result.structuredContent);
    if (result.isError || (!group.success && !single.success)) {
      markUnavailable();
      return;
    }
    const grant = group.success ? result._meta?.groupToken : result._meta?.cardToken;
    token = typeof grant === 'string' && grant ? grant : undefined;
    const tasks = group.data?.tasks ?? (single.data ? [single.data] : []);
    publish({
      group: group.data,
      task: single.data,
      connection: tasks.every(isFinal) ? 'connected' : 'waiting',
    });
    schedule();
  });
  app.addEventListener('toolcancelled', () => {
    if (!state.task && !state.group) {
      markUnavailable();
    }
  });
  app.addEventListener('hostcontextchanged', applyContext);
  app.onteardown = () => {
    close();
    return {};
  };
  document.addEventListener('visibilitychange', schedule);
  app
    .connect()
    .then(() => applyContext(app.getHostContext()))
    .catch(markUnavailable);
}
