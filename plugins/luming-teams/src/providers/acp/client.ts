import {
  PROTOCOL_VERSION,
  type ClientContext,
  type NewSessionResponse,
  type StopReason,
} from '@agentclientprotocol/sdk';
import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import type {
  PromptControls,
  ProviderSession,
  SessionProvider,
} from '../../core/ports/provider.ts';
import { selectOptions } from './options.ts';
import { connect, type AgentCommand } from './transport.ts';

function deadline(timeoutMs: number) {
  return { cancellationSignal: AbortSignal.timeout(timeoutMs), stopWaitingOnCancel: true };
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

async function initialize(agent: ClientContext, timeout: number) {
  const hello = await agent.request(
    'initialize',
    {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
    },
    deadline(timeout),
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
    return await initialize(connection.agent, command.controlTimeoutMs ?? 15000);
  } finally {
    await dispose();
  }
}

async function openSession(
  agent: ClientContext,
  cwd: string,
  previous: ProviderSessionId | undefined,
  timeout: number,
) {
  await initialize(agent, timeout);

  const request = { cwd, mcpServers: [] };
  if (previous !== undefined) {
    const result = await agent.request(
      'session/resume',
      { ...request, sessionId: previous },
      deadline(timeout),
    );

    return { id: previous, options: selectOptions(result.configOptions) };
  }

  const result = await agent.request<NewSessionResponse>('session/new', request, deadline(timeout));
  if (!result.sessionId.trim()) {
    throw new Error('Missing ACP session ID.');
  }

  return {
    id: result.sessionId as ProviderSessionId,
    options: selectOptions(result.configOptions),
  };
}

async function open(
  command: AgentCommand,
  cwd: string,
  previous?: ProviderSessionId,
): Promise<ProviderSession> {
  let active: Awaited<ReturnType<typeof openSession>> | undefined;
  let pending: { chunks: string[]; controls?: PromptControls } | undefined;
  const { connection, dispose } = connect(command, cwd, (event) => {
    if (!active || event.sessionId !== active.id) {
      return;
    }

    const update = event.update;
    if (update.sessionUpdate === 'config_option_update') {
      active.options = selectOptions(update.configOptions);
    } else if (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text') {
      pending?.chunks.push(update.content.text);
    } else if (update.sessionUpdate === 'tool_call') {
      pending?.controls?.onTool();
    }
  });
  const agent = connection.agent;
  const timeout = command.controlTimeoutMs ?? 15000;
  try {
    active = await openSession(agent, cwd, previous, timeout);
  } catch (error) {
    await dispose();
    throw error;
  }

  const session = active;
  const sessionId = session.id;

  async function setOption(id: string, value: string) {
    const option = session.options.find((entry) => entry.id === id);
    if (!option?.choices.some((choice) => choice.value === value)) {
      throw new Error('Unavailable ACP configuration value for ' + id);
    }
    if (option.currentValue === value) {
      return;
    }

    const response = await agent.request(
      'session/set_config_option',
      { sessionId, configId: id, value },
      deadline(timeout),
    );
    session.options = selectOptions(response.configOptions);
    if (session.options.find((entry) => entry.id === id)?.currentValue !== value) {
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
    pending = { chunks, controls };

    function cancel() {
      agent.notify('session/cancel', { sessionId }).catch((error: unknown) => {
        connection.close(error);
      });
    }

    controls?.signal.addEventListener('abort', cancel, { once: true });

    try {
      const result = await agent.request(
        'session/prompt',
        {
          sessionId,
          prompt: [{ type: 'text', text }],
        },
        deadline(command.promptTimeoutMs ?? 180000),
      );

      return { text: chunks.join(''), stopReason: requireStopReason(result?.stopReason) };
    } finally {
      controls?.signal.removeEventListener('abort', cancel);
      pending = undefined;
    }
  }

  async function close() {
    try {
      if (!connection.signal.aborted) {
        await agent.request('session/close', { sessionId }, deadline(timeout));
      }
    } finally {
      await dispose();
    }
  }

  return {
    id: sessionId,
    get options() {
      return session.options;
    },
    setOption,
    prompt,
    close,
  };
}

export function createAcpProvider(command: AgentCommand & { id: string }): SessionProvider {
  return { id: command.id as ProviderId, open: (cwd, previous) => open(command, cwd, previous) };
}
