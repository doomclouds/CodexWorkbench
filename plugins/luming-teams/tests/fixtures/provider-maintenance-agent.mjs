import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

assert.deepEqual(process.argv.slice(2, 4), ['--profile', 'acp']);
assert.equal(process.env.DSH_PERMISSION_MODE, 'read-only');
const diagnostic =
  process.argv[4] === '--patch' &&
  JSON.parse(readFileSync(process.argv[5], 'utf8')).some(
    (row) => row.id === 'session-persistence-jsonl',
  );
const scenario = JSON.parse(
  readFileSync(new URL('provider-maintenance-scenario.json', import.meta.url), 'utf8'),
);
const trace = new URL('provider-maintenance-trace.ndjson', import.meta.url);
const models = scenario.groups.flatMap((group) => group.options);
const efforts = [
  { value: 'medium', name: 'Medium' },
  { value: 'high', name: 'High' },
  { value: 'max', name: 'Max' },
];

let sessionId = randomUUID();
let model = models[0].value;
let effort = 'medium';

function configOptions() {
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: model,
      options: scenario.groups,
    },
    {
      id: 'reasoning_effort',
      name: 'Reasoning effort',
      category: 'thought_level',
      type: 'select',
      currentValue: effort,
      options: efforts,
    },
  ];
}

function send(message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}

setTimeout(() => process.exit(124), 15_000).unref();
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { id, method, params } = JSON.parse(line);
  appendFileSync(trace, JSON.stringify({ diagnostic, method, params }) + '\n');
  if (scenario.offline) {
    assert.equal(method, 'initialize');
    process.exitCode = 9;
    process.stdin.destroy();
    break;
  }

  let result;
  switch (method) {
    case 'initialize':
      assert.equal(params.protocolVersion, 1);
      result = {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: { resume: {}, close: {} } },
        authMethods: [],
      };
      break;
    case 'session/new':
      result = { sessionId, configOptions: configOptions() };
      break;
    case 'session/resume':
      sessionId = params.sessionId;
      result = { configOptions: configOptions() };
      break;
    case 'session/set_config_option':
      assert.equal(params.sessionId, sessionId);
      if (params.configId === 'model') {
        assert.ok(models.some(({ value }) => value === params.value));
        model = params.value;
      } else {
        assert.equal(params.configId, 'reasoning_effort');
        assert.ok(efforts.some(({ value }) => value === params.value));
        effort = params.value;
      }
      result = { configOptions: configOptions() };
      break;
    case 'session/prompt':
      assert.equal(diagnostic, false, 'Model discovery must not send a prompt');
      assert.equal(params.sessionId, sessionId);
      send({
        method: 'session/update',
        params: {
          sessionId,
          update: {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: '维护状态核验完成。' },
          },
        },
      });
      result = { stopReason: 'end_turn' };
      break;
    case 'session/close':
      assert.equal(params.sessionId, sessionId);
      result = {};
      break;
    default:
      throw new Error('Unsupported fixture method: ' + method);
  }
  send({ id, result });
}
