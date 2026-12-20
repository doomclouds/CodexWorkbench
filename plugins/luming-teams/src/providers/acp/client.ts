import {
  PROTOCOL_VERSION,
  RequestError,
  type ClientConnection,
  type NewSessionResponse,
  type StopReason,
} from '@agentclientprotocol/sdk';
import { defaultControlTimeoutMs, defaultPromptTimeoutMs } from '../../contracts/configuration.ts';
import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import { ProviderExecutionError } from '../../contracts/provider.ts';
import type {
  PromptControls,
  ProviderSession,
  SessionOpenObserver,
  SessionProvider,
} from '../../core/ports/provider.ts';
import { createActivityTracker } from './activity.ts';
import { readOptions } from './options.ts';
import { connect, type AgentCommand } from './transport.ts';

function deadline(timeoutMs: number) {
  return { cancellationSignal: AbortSignal.timeout(timeoutMs), stopWaitingOnCancel: true };
}

async function withDeadline<T>(
  connection: ClientConnection,
  timeoutMs: number,
  send: (options: ReturnType<typeof deadline>) => Promise<T>,
  prompt = false,
): Promise<T> {
  const options = deadline(timeoutMs);
  try {
    return await send(options);
  } catch (error) {
    if (options.cancellationSignal.aborted) {
      throw new ProviderExecutionError(
        prompt ? 'provider_timeout' : 'provider_control_timeout',
        timeoutMs,
        error,
      );
    }

    if (connection.signal.aborted) {
      if (connection.signal.reason instanceof ProviderExecutionError) {
        throw connection.signal.reason;
      }

      throw new ProviderExecutionError('provider_disconnected', undefined, error);
    }

    if (error instanceof RequestError && error.code === -32000) {
      throw new ProviderExecutionError('provider_auth_required', undefined, error);
    }

    throw new ProviderExecutionError('provider_request_failed', undefined, error);
  }
}

function requireStopReason(reason: unknown): StopReason {
  switch (reason) {
    case 'end_turn':
    case 'max_tokens':
    case 'max_turn_requests':
    case 'refusal':
    case 'cancelled':
      return reason;
    default:
      throw new Error('Invalid ACP prompt stop reason.');
  }
}

function requireSessionId(id: unknown): ProviderSessionId {
  if (typeof id !== 'string' || !id.isWellFormed() || !id.trim()) {
    throw new Error('Invalid ACP session ID.');
  }

  return id as ProviderSessionId;
}

async function initialize(connection: ClientConnection, timeout: number) {
  const hello = await withDeadline(connection, timeout, (options) =>
    connection.agent.request(
      'initialize',
      { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} },
      options,
    ),
  );

  if (hello.protocolVersion !== PROTOCOL_VERSION) {
    throw new Error('Unsupported ACP protocol version.');
  }

  const capabilities = hello.agentCapabilities?.sessionCapabilities;
  if (!capabilities?.resume || !capabilities.close) {
    throw new Error('Long-lived sessions require ACP resume and close capabilities.');
  }

  return { protocolVersion: hello.protocolVersion, canResume: true, canClose: true };
}

export async function testAcpConnection(command: AgentCommand, cwd: string) {
  const { connection, dispose } = connect(command, cwd);
  try {
    return await initialize(connection, command.controlTimeoutMs ?? defaultControlTimeoutMs);
  } finally {
    await dispose();
  }
}

async function openSession(
  connection: ClientConnection,
  cwd: string,
  previous: ProviderSessionId | undefined,
  timeout: number,
  observer?: SessionOpenObserver,
) {
  await initialize(connection, timeout);
  observer?.opening(previous !== undefined);

  const agent = connection.agent;
  const request = { cwd, mcpServers: [] };
  if (previous !== undefined) {
    const result = await withDeadline(connection, timeout, (options) =>
      agent.request('session/resume', { ...request, sessionId: previous }, options),
    );

    return { id: previous, options: readOptions(result.configOptions) };
  }

  const result = await withDeadline(connection, timeout, (options) =>
    agent.request<NewSessionResponse>('session/new', request, options),
  );

  return {
    id: requireSessionId(result?.sessionId),
    options: readOptions(result.configOptions),
  };
}

async function open(
  command: AgentCommand,
  cwd: string,
  previous?: ProviderSessionId,
  observer?: SessionOpenObserver,
): Promise<ProviderSession> {
  let active: Awaited<ReturnType<typeof openSession>> | undefined;
  let pending:
    | {
        chunks: string[];
        controls?: PromptControls;
        working: boolean;
        activity: ReturnType<typeof createActivityTracker>;
      }
    | undefined;

  function markWorking() {
    if (pending && !pending.working) {
      pending.working = true;
      pending.controls?.onWorking?.();
    }
  }

  observer?.connecting();
  const { connection, dispose } = connect(command, cwd, (event) => {
    if (!active || event.sessionId !== active.id) {
      return;
    }

    const update = event.update;
    if (update.sessionUpdate === 'config_option_update') {
      try {
        active.options = readOptions(update.configOptions);
      } catch (error) {
        connection.close(new ProviderExecutionError('provider_update_failed', undefined, error));
      }
    } else if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
      pending?.chunks.push(update.content.text);
      markWorking();
    } else if (update.sessionUpdate === 'agent_thought_chunk') {
      markWorking();
    } else if (update.sessionUpdate === 'tool_call') {
      markWorking();
    }

    if (!pending) {
      return;
    }

    try {
      for (const activity of pending.activity.observe(update)) {
        if (activity.kind === 'tool_started') {
          pending.controls?.onTool?.();
        }
        pending.controls?.onActivity?.(activity);
      }
    } catch (error) {
      connection.close(new ProviderExecutionError('provider_update_failed', undefined, error));
    }
  });
  const agent = connection.agent;
  const timeout = command.controlTimeoutMs ?? defaultControlTimeoutMs;
  try {
    active = await openSession(connection, cwd, previous, timeout, observer);
  } catch (error) {
    await dispose();
    throw error;
  }

  const session = active;
  const sessionId = session.id;

  async function setOption(id: string, value: string) {
    const option = session.options.find((entry) => entry.view.id === id);
    if (!option?.view.choices.some((choice) => choice.value === value)) {
      throw new Error('Unavailable ACP configuration value for ' + id);
    }
    if (option.view.currentValue === value) {
      return;
    }

    const response = await withDeadline(connection, timeout, (options) =>
      agent.request(
        'session/set_config_option',
        { sessionId, configId: option.protocolId, value },
        options,
      ),
    );
    session.options = readOptions(response.configOptions);
    if (session.options.find((entry) => entry.view.id === id)?.view.currentValue !== value) {
      throw new Error('ACP did not apply the requested value for ' + id);
    }
  }

  async function prompt(text: string, controls?: PromptControls) {
    if (pending) {
      throw new Error('A prompt is already in progress.');
    }
    if (controls?.signal.aborted) {
      return { text: '', stopReason: 'cancelled' };
    }

    const chunks: string[] = [];
    pending = { chunks, controls, working: false, activity: createActivityTracker() };

    function cancel() {
      agent.notify('session/cancel', { sessionId }).catch((error: unknown) => {
        connection.close(error);
      });
    }

    controls?.signal.addEventListener('abort', cancel, { once: true });

    try {
      const result = await withDeadline(
        connection,
        command.promptTimeoutMs ?? defaultPromptTimeoutMs,
        (options) =>
          agent.request('session/prompt', { sessionId, prompt: [{ type: 'text', text }] }, options),
        true,
      );

      return { text: chunks.join(''), stopReason: requireStopReason(result?.stopReason) };
    } catch (error) {
      const partial = chunks.join('');
      if (partial) {
        controls?.onPartial?.(partial);
      }

      throw error;
    } finally {
      controls?.signal.removeEventListener('abort', cancel);
      pending = undefined;
    }
  }

  async function close() {
    try {
      if (!connection.signal.aborted) {
        await withDeadline(connection, timeout, (options) =>
          agent.request('session/close', { sessionId }, options),
        );
      }
    } finally {
      await dispose();
    }
  }

  return {
    id: sessionId,
    get options() {
      return session.options.map((entry) => entry.view);
    },
    setOption,
    prompt,
    close,
  };
}

export function createAcpProvider(command: AgentCommand & { id: string }): SessionProvider {
  return {
    id: command.id as ProviderId,
    open: (cwd, previous, observer) => open(command, cwd, previous, observer),
  };
}
