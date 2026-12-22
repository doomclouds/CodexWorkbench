import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const mode = process.argv[2] === '--profile' ? 'http' : process.argv[2];
const sessionId = 'member-channel-session';
const configOptions = [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'model-small',
    options: [{ value: 'model-small', name: 'Small' }],
  },
];
let mcp;
let pendingPrompt;

function send(message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}

function update(value, target = sessionId) {
  send({ method: 'session/update', params: { sessionId: target, update: value } });
}

function plans() {
  const first = { content: 'Inspect the implementation', priority: 'high', status: 'pending' };
  const next = { ...first, status: 'in_progress' };
  update({ sessionUpdate: 'plan', entries: [first] });
  update({ sessionUpdate: 'plan', entries: [first] });
  update({ sessionUpdate: 'plan', entries: [next] });
  update({ sessionUpdate: 'plan', entries: [first] }, 'different-session');
  const plan = { type: 'items', planId: 'roadmap', entries: [next] };
  update({ sessionUpdate: 'plan_update', plan });
  update({ sessionUpdate: 'plan_update', plan });
  update({
    sessionUpdate: 'plan_update',
    plan: { type: 'markdown', planId: 'roadmap', content: '## Review the results' },
  });
  update({ sessionUpdate: 'plan_removed', planId: 'unknown-plan' });
  update({ sessionUpdate: 'plan_removed', planId: 'roadmap' });
  update({ sessionUpdate: 'plan_removed', planId: 'roadmap' });
  update({
    sessionUpdate: 'agent_thought_chunk',
    content: { type: 'text', text: 'hidden thought' },
  });
  update({ sessionUpdate: 'tool_call', toolCallId: 'tool', title: 'private tool', kind: 'read' });
}

async function handle(method, params, id) {
  switch (method) {
    case 'initialize':
      appendFileSync(
        'trace.ndjson',
        JSON.stringify({ method, plans: !!params.clientCapabilities.plan }) + '\n',
      );

      return {
        protocolVersion: 1,
        agentCapabilities: {
          sessionCapabilities: { resume: {}, close: {} },
          ...(mode === 'missing' ? {} : { mcpCapabilities: { http: mode !== 'false' } }),
        },
        authMethods: [],
      };
    case 'session/new':
    case 'session/resume': {
      appendFileSync(
        'trace.ndjson',
        JSON.stringify({ method, mounts: params.mcpServers.length }) + '\n',
      );

      if (params.mcpServers.length) {
        assert.equal(params.mcpServers.length, 1);
        const server = params.mcpServers[0];
        assert.equal(server.type, 'http');
        assert.equal(server.name, 'luming-teams');
        assert.match(server.headers[0].name, /^Authorization$/u);
        assert.ok(server.headers[0].value.startsWith('Bearer '));
        mcp = server;
      }
      if (method === 'session/new' && mode === 'fail-open') {
        throw new Error('open rejected');
      }
      if (method === 'session/resume' && mode === 'fail-resume') {
        throw new Error('resume rejected');
      }

      return { ...(method === 'session/new' ? { sessionId } : {}), configOptions };
    }
    case 'session/prompt': {
      if (mcp && mode === 'http') {
        const client = new Client({ name: 'fixture-member', version: '1.0.0' });
        try {
          await client.connect(
            new StreamableHTTPClientTransport(new URL(mcp.url), {
              requestInit: {
                headers: Object.fromEntries(mcp.headers.map(({ name, value }) => [name, value])),
              },
            }),
          );
          const { tools } = await client.listTools();
          assert.ok(tools.some((tool) => tool.name === 'check_messages'));
          const result = await client.callTool({ name: 'check_messages', arguments: {} });
          assert.ok(!result.isError);
        } finally {
          await client.close();
        }
      }
      plans();
      if (mode === 'cancel') {
        pendingPrompt = id;
        return;
      }
      update({
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'fixture completed' },
      });

      return { stopReason: 'end_turn' };
    }
    case 'session/cancel':
      send({ id: pendingPrompt, result: { stopReason: 'cancelled' } });
      return;
    case 'session/close':
      if (mode === 'fail-close') {
        throw new Error('close rejected');
      }

      return {};
    default:
      throw new Error('Unexpected fixture method');
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { method, params, id } = JSON.parse(line);
  try {
    const result = await handle(method, params, id);
    if (result !== undefined) {
      send({ id, result });
    }
  } catch (error) {
    const label = error instanceof Error ? error.name : 'Unknown error';
    send({ id, error: { code: -32603, message: 'Fixture request failed (' + label + ')' } });
  }
}
