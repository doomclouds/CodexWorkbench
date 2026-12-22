import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

let sessionId;
let server;
let activePrompt;

const configOptions = [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'model-small',
    options: [{ value: 'model-small', name: 'Small' }],
  },
  {
    id: 'reasoning_effort',
    name: 'Reasoning Effort',
    category: 'thought_level',
    type: 'select',
    currentValue: 'medium',
    options: [{ value: 'medium', name: 'Medium' }],
  },
];

function send(message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}

function result(id, value) {
  send({ id, result: value });
}

function failure(id, message) {
  send({ id, error: { code: -32603, message } });
}

function readMemberServer(servers) {
  if (!servers.length) {
    return;
  }

  const entry = servers.find((item) => item.name === 'luming-teams');
  if (!entry || entry.type !== 'http') {
    throw new Error('The member communication fixture needs the Teams HTTP bridge.');
  }

  const url = new URL(entry.url);
  const authorization = entry.headers.find(({ name }) => name.toLowerCase() === 'authorization');
  if (
    url.origin !== `http://127.0.0.1:${url.port}` ||
    url.pathname !== '/mcp' ||
    !authorization?.value.startsWith('Bearer ')
  ) {
    throw new Error('Invalid member bridge endpoint or authorization.');
  }

  return {
    url,
    headers: { Authorization: authorization.value },
  };
}

async function communicate(signal) {
  if (!server) {
    throw new Error('No member communication server.');
  }

  const client = new Client({ name: 'teams-communication-fixture', version: '1' });
  const transport = new StreamableHTTPClientTransport(server.url, {
    requestInit: { headers: server.headers },
  });
  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args }, undefined, { signal });
    if (response.isError || !Array.isArray(response.structuredContent?.messages)) {
      throw new Error('Member tool failed: ' + name);
    }

    return response.structuredContent;
  }

  try {
    await client.connect(transport, { signal });
    const { tools } = await client.listTools({}, { signal });
    assert.deepEqual(tools.map(({ name }) => name).sort(), [
      'ask_leader',
      'check_messages',
      'report_progress',
    ]);

    const first = await call('report_progress', {
      requestId: randomUUID(),
      text: '已完成初步核查',
      stage: '核查',
      next: '等待主代理决定',
    });
    let received = await call('ask_leader', {
      requestId: randomUUID(),
      text: '请提供本次验收随机值',
      waitMs: 15000,
      acknowledge: first.messages.map(({ sequence }) => sequence),
    });
    const question = received.recorded;
    assert.ok(Number.isInteger(question));
    let answer;
    const deadline = Date.now() + 60000;
    while (!answer && Date.now() < deadline) {
      answer = received.messages.find(
        (message) => message.kind === 'answer' && message.replyTo === question,
      );
      received = await call('check_messages', {
        acknowledge: received.messages.map(({ sequence }) => sequence),
        waitMs: answer ? 0 : 15000,
      });
    }
    assert.ok(answer, 'The leader did not answer the fixture question.');

    const last = await call('report_progress', {
      requestId: randomUUID(),
      text: '已核对主代理回复',
      stage: '核验',
      next: '提交交付',
      acknowledge: received.messages.map(({ sequence }) => sequence),
    });
    await call('check_messages', { acknowledge: last.messages.map(({ sequence }) => sequence) });

    return `验收随机值：${answer.text}`;
  } finally {
    await client.close();
  }
}

function prompt(id, params) {
  assert.equal(params.sessionId, sessionId);
  assert.equal(activePrompt, undefined);
  const controller = new AbortController();
  activePrompt = controller;
  void communicate(controller.signal)
    .then((text) => {
      if (controller.signal.aborted) {
        result(id, { stopReason: 'cancelled' });
        return;
      }

      send({
        method: 'session/update',
        params: {
          sessionId: params.sessionId,
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
        },
      });
      result(id, { stopReason: 'end_turn' });
    })
    .catch((error) => {
      if (controller.signal.aborted) {
        result(id, { stopReason: 'cancelled' });
      } else {
        failure(
          id,
          error instanceof assert.AssertionError
            ? 'Fixture member communication assertion failed.'
            : 'Fixture member communication failed.',
        );
      }
    })
    .finally(() => {
      activePrompt = undefined;
    });
}

function handleRequest({ id, method, params }) {
  switch (method) {
    case 'initialize':
      assert.equal(params.protocolVersion, 1);
      result(id, {
        protocolVersion: 1,
        agentCapabilities: {
          mcpCapabilities: { http: true },
          sessionCapabilities: { resume: {}, close: {} },
        },
        authMethods: [],
      });
      break;
    case 'session/new':
      sessionId = randomUUID();
      server = readMemberServer(params.mcpServers);
      result(id, { sessionId, configOptions });
      break;
    case 'session/resume':
      sessionId = params.sessionId;
      server = readMemberServer(params.mcpServers);
      result(id, { configOptions });
      break;
    case 'session/set_config_option':
      assert.equal(params.sessionId, sessionId);
      assert.ok(
        configOptions.some(
          ({ id, currentValue }) => id === params.configId && currentValue === params.value,
        ),
      );
      result(id, { configOptions });
      break;
    case 'session/prompt':
      prompt(id, params);
      break;
    case 'session/cancel':
      assert.equal(params.sessionId, sessionId);
      activePrompt?.abort();
      break;
    case 'session/close':
      assert.equal(params.sessionId, sessionId);
      activePrompt?.abort();
      sessionId = undefined;
      server = undefined;
      result(id, {});
      break;
    default:
      failure(id, 'Fixture unsupported ACP method.');
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const message = JSON.parse(line);
  try {
    handleRequest(message);
  } catch (error) {
    failure(
      message.id,
      error instanceof assert.AssertionError
        ? 'Fixture ACP request assertion failed.'
        : 'Fixture ACP request failed.',
    );
  }
}
activePrompt?.abort();
