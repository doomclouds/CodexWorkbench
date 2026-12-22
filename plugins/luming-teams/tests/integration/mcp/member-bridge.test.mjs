import assert from 'node:assert/strict';
import { request } from 'node:http';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { openMemberBridge } from '../../../src/server/member/bridge.ts';

function channel() {
  const controller = new AbortController();
  const calls = [];
  const message = {
    taskId: 'private-task-identifier',
    sequence: 2,
    sender: 'leader',
    recipient: 'member',
    kind: 'question',
    text: '能否提供可核实的证据？',
    status: 'pending',
    at: 1,
    updatedAt: 1,
  };

  return {
    controller,
    calls,
    channel: {
      signal: controller.signal,
      async exchange(input) {
        calls.push(input);
        return {
          recorded: input.message ? 3 : undefined,
          messages: [message],
          pending: input.message?.kind === 'question' ? true : undefined,
        };
      },
    },
  };
}

async function connect(t, bridge) {
  const client = new Client({ name: 'member-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(bridge.url), {
    requestInit: { headers: { Authorization: `Bearer ${bridge.token}` } },
  });
  await client.connect(transport);
  t.after(() => client.close());

  return client;
}

function post(url, headers = {}, method = 'POST') {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      clientInfo: { name: 'member-test', version: '1.0.0' },
      protocolVersion: '2025-03-26',
      capabilities: {},
    },
  });

  return new Promise((resolve, reject) => {
    const connection = request(
      url,
      {
        method,
        headers: {
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...headers,
        },
      },
      (response) => {
        response.setEncoding('utf8');
        let content = '';
        response.on('data', (chunk) => {
          content += chunk;
        });
        response.on('end', () => resolve({ status: response.statusCode, content }));
        response.on('error', reject);
      },
    );
    connection.on('error', reject);
    connection.end(body);
  });
}

test('member MCP exposes only the task communication tools and their strict inputs', async (t) => {
  const member = channel();
  const bridge = await openMemberBridge(member.channel);
  t.after(() => bridge.close());
  const client = await connect(t, bridge);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'ask_leader',
    'check_messages',
    'report_progress',
  ]);
  assert.match(client.getInstructions(), /mcp__luming-teams__report_progress/u);
  assert.match(client.getInstructions(), /mcp__luming-teams__ask_leader/u);
  assert.match(client.getInstructions(), /最终交付前.*mcp__luming-teams__check_messages/u);

  const report = await client.callTool({
    name: 'report_progress',
    arguments: { requestId: 'progress-1', text: '已复现', stage: '验证', next: '建立反例' },
  });
  assert.equal(report.structuredContent.recorded, 3);
  assert.deepEqual(report.structuredContent.messages, [
    {
      sequence: 2,
      kind: 'question',
      text: '能否提供可核实的证据？',
    },
  ]);
  assert.deepEqual(JSON.parse(report.content[0].text), report.structuredContent);
  assert.equal(JSON.stringify(report).includes('private-task-identifier'), false);
  assert.equal(JSON.stringify(report).includes(bridge.token), false);
  assert.equal(member.calls[0].message.kind, 'report');
  assert.equal(member.calls[0].acknowledge, undefined);

  await client.callTool({
    name: 'report_progress',
    arguments: { requestId: 'answer-1', text: '复现记录 xyz', replyTo: 2, acknowledge: [2] },
  });
  assert.equal(member.calls[1].message.kind, 'answer');
  assert.equal(member.calls[1].message.replyTo, 2);
  assert.deepEqual(member.calls[1].acknowledge, [2]);

  const ask = await client.callTool({
    name: 'ask_leader',
    arguments: { requestId: 'question-1', text: '需要确认执行范围' },
  });
  assert.equal(ask.structuredContent.pending, true);
  assert.equal(member.calls[2].message.kind, 'question');
  assert.equal(member.calls[2].waitMs, 15000);

  await client.callTool({ name: 'check_messages', arguments: {} });
  assert.deepEqual(member.calls[3], { waitMs: 0 });
  await client.callTool({ name: 'check_messages', arguments: { waitMs: 20000, acknowledge: [2] } });
  assert.deepEqual(member.calls[4], { waitMs: 20000, acknowledge: [2] });

  for (const input of [
    { name: 'report_progress', arguments: { requestId: 'x', text: 'x', taskId: 'another-task' } },
    { name: 'report_progress', arguments: { requestId: 'x', text: '   ' } },
    { name: 'report_progress', arguments: { requestId: 'x', text: 'x'.repeat(2001) } },
    { name: 'report_progress', arguments: { requestId: 'x', text: 'x', replyTo: 0 } },
    { name: 'ask_leader', arguments: { requestId: 'x', text: 'x', waitMs: 20001 } },
    {
      name: 'check_messages',
      arguments: { acknowledge: Array.from({ length: 11 }, (_, index) => index + 1) },
    },
    { name: 'team_get', arguments: { taskId: 'another-task' } },
  ]) {
    const result = await client.callTool(input);
    assert.equal(result.isError, true);
  }

  assert.equal(member.calls.length, 5);
});

test('member leases share a local listener but enforce independent authorization and revocation', async (t) => {
  const first = channel();
  const second = channel();
  const [left, right] = await Promise.all([
    openMemberBridge(first.channel),
    openMemberBridge(second.channel),
  ]);
  t.after(() => left.close());
  t.after(() => right.close());
  assert.match(left.url, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/u);
  assert.equal(left.url, right.url);
  assert.notEqual(left.token, right.token);
  const leftAuth = { Authorization: `Bearer ${left.token}` };
  const rightAuth = { Authorization: `Bearer ${right.token}` };

  assert.equal((await post(left.url)).status, 401);
  assert.equal((await post(left.url, { Authorization: 'Bearer unknown' })).status, 401);
  assert.equal((await post(left.url, { ...leftAuth, Host: 'remote.example' })).status, 403);
  assert.equal(
    (await post(left.url, { ...leftAuth, Origin: 'https://remote.example' })).status,
    403,
  );
  assert.equal((await post(left.url, leftAuth, 'GET')).status, 405);
  assert.equal((await post(left.url.replace('/mcp', '/other'), leftAuth)).status, 404);

  const leftClient = await connect(t, left);
  const rightClient = await connect(t, right);
  await leftClient.callTool({
    name: 'report_progress',
    arguments: { requestId: 'same', text: 'left' },
  });
  await rightClient.callTool({
    name: 'report_progress',
    arguments: { requestId: 'same', text: 'right' },
  });
  assert.equal(first.calls[0].message.text, 'left');
  assert.equal(second.calls[0].message.text, 'right');

  await left.close();
  await left.close();
  assert.equal((await post(left.url, leftAuth)).status, 401);
  assert.equal((await post(right.url, rightAuth)).status, 200);
  second.controller.abort();
  assert.equal((await post(right.url, rightAuth)).status, 401);
  await right.close();
  await assert.rejects(post(right.url, rightAuth));
});

test('closing one bridge revokes the response of an in-flight tool call', async (t) => {
  const entered = Promise.withResolvers();
  const result = Promise.withResolvers();
  const controller = new AbortController();
  const bridge = await openMemberBridge({
    signal: controller.signal,
    async exchange() {
      entered.resolve();
      return result.promise;
    },
  });
  t.after(() => bridge.close());
  const other = await openMemberBridge(channel().channel);
  t.after(() => other.close());
  const client = await connect(t, bridge);
  const call = client.callTool({ name: 'check_messages', arguments: {} });
  await entered.promise;
  await bridge.close();
  result.resolve({ messages: [{ sequence: 1, kind: 'instruction', text: 'confidential' }] });
  const response = await call;
  assert.equal(response.isError, true);
  assert.match(response.content[0].text, /通信已结束/u);
  assert.equal(JSON.stringify(response).includes('confidential'), false);
});

test('member MCP does not return exceptions from its channel', async (t) => {
  const controller = new AbortController();
  const secret = 'secret-diagnostic-not-for-members';
  const bridge = await openMemberBridge({
    signal: controller.signal,
    exchange: async () => {
      throw new Error(secret);
    },
  });
  t.after(() => bridge.close());
  const client = await connect(t, bridge);
  const response = await client.callTool({ name: 'check_messages', arguments: {} });
  assert.equal(response.isError, true);
  assert.equal(JSON.stringify(response).includes(secret), false);
  assert.match(response.content[0].text, /通信未完成/u);
});
