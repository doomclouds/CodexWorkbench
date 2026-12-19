import {
  PROTOCOL_VERSION,
  type ClientContext,
  type NewSessionResponse,
  type SessionNotification,
} from '@agentclientprotocol/sdk';
import type { ProviderId, ProviderSessionId } from '../../contracts/identity.ts';
import type { ProviderSession, SessionProvider } from '../../core/ports/provider.ts';
import { selectOptions } from './options.ts';
import { connect, type AgentCommand } from './transport.ts';

function deadline(timeoutMs: number) {
  return { cancellationSignal: AbortSignal.timeout(timeoutMs), stopWaitingOnCancel: true };
}

async function openSession(
  agent: ClientContext,
  cwd: string,
  previous: ProviderSessionId | undefined,
  timeout: number,
) {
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
  let collect: ((event: SessionNotification) => void) | undefined;
  const { connection, dispose } = connect(command, cwd, (event) => collect?.(event));
  const agent = connection.agent;
  const timeout = command.timeoutMs ?? 15000;
  let session;
  try {
    session = await openSession(agent, cwd, previous, timeout);
  } catch (error) {
    await dispose();
    throw error;
  }

  const sessionId = session.id;
  let options = session.options;

  async function setOption(id: string, value: string) {
    const option = options.find((entry) => entry.id === id);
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
    options = selectOptions(response.configOptions);
    if (options.find((entry) => entry.id === id)?.currentValue !== value) {
      throw new Error('ACP did not apply the requested value for ' + id);
    }
  }

  async function prompt(text: string) {
    if (collect) {
      throw new Error('A prompt is already in progress.');
    }

    const chunks: string[] = [];
    collect = (event) => {
      const update = event.update;
      if (event.sessionId !== sessionId || update.sessionUpdate !== 'agent_message_chunk') {
        return;
      }

      if (update.content.type === 'text') {
        chunks.push(update.content.text);
      }
    };

    try {
      const result = await agent.request(
        'session/prompt',
        {
          sessionId,
          prompt: [{ type: 'text', text }],
        },
        deadline(command.timeoutMs ?? 180000),
      );

      return { text: chunks.join(''), stopReason: result.stopReason };
    } finally {
      collect = undefined;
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
      return options;
    },
    setOption,
    prompt,
    close,
  };
}

export function createAcpProvider(command: AgentCommand & { id: string }): SessionProvider {
  return { id: command.id as ProviderId, open: (cwd, previous) => open(command, cwd, previous) };
}
