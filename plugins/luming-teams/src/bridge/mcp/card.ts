import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';
import { cardSchema, type CardView } from '../../contracts/card.ts';

export type Connection = 'waiting' | 'connected' | 'unavailable';

export interface CardState {
  task?: CardView;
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
  const app = new App({ name: 'Luming Teams', version: '0.0.0' }, {});
  let state: CardState = { connection: 'waiting' };
  let token: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: AbortController | undefined;
  let disposed = false;
  let hostVariableNames: string[] = [];

  function applyContext(context?: McpUiHostContext) {
    if (context?.theme) {
      applyDocumentTheme(context.theme);
    }
    if (context?.styles) {
      for (const name of hostVariableNames) {
        document.documentElement.style.removeProperty(name);
      }
      const { variables } = context.styles;
      if (variables) {
        applyHostStyleVariables(variables);
      }
      hostVariableNames = Object.keys(variables ?? {});
    }
  }

  function publish(next: CardState) {
    if (!disposed) {
      state = next;
      onState(state);
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (!state.task || !token || disposed) {
      return;
    }
    if (document.hidden || pending || isFinal(state.task)) {
      return;
    }

    let interval = state.task.status === 'submitted' ? 3000 : 1000;
    if (state.connection === 'unavailable') {
      interval = 5000;
    }
    timer = setTimeout(() => {
      refresh().catch(markUnavailable).finally(schedule);
    }, interval);
  }

  function markUnavailable() {
    publish({ ...state, connection: 'unavailable' });
  }

  function merge(view: CardView) {
    const current = state.task;
    if (current && (view.taskId !== current.taskId || view.memberId !== current.memberId)) {
      throw new Error('Unrelated task or member result');
    }

    if (current && view.revision <= current.revision) {
      publish({ task: current, connection: 'connected' });
      return;
    }

    const task = {
      ...view,
      memberName: view.memberName ?? current?.memberName,
      modelId: view.modelId ?? current?.modelId,
    };
    publish({ task, connection: 'connected' });
  }

  async function refresh() {
    const task = state.task;
    if (!task || !token || disposed) {
      return;
    }
    if (document.hidden || pending || isFinal(task)) {
      return;
    }

    pending = new AbortController();
    try {
      const result = await app.callServerTool(
        {
          name: 'team_progress',
          arguments: { taskId: task.taskId, cardToken: token, afterRevision: task.revision },
        },
        { signal: pending.signal, timeout: 10000, resetTimeoutOnProgress: false },
      );

      if (result.isError) {
        throw new Error('Task progress unavailable');
      }

      merge(cardSchema.parse(result.structuredContent));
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
    if (disposed || state.task) {
      return;
    }

    const view = cardSchema.safeParse(result.structuredContent);
    const cardToken = result._meta?.cardToken;
    if (result.isError || !view.success) {
      publish({ connection: 'unavailable' });
      return;
    }
    token = typeof cardToken === 'string' && cardToken ? cardToken : undefined;
    if (!token && !isFinal(view.data)) {
      publish({ task: view.data, connection: 'unavailable' });
      return;
    }
    merge(view.data);
    schedule();
  });
  app.addEventListener('toolcancelled', () => {
    if (!state.task) {
      publish({ connection: 'unavailable' });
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
