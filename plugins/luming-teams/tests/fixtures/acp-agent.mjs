import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';

const [mode = 'normal', argument] = process.argv.slice(2);
const launcher = mode === '--profile';
let sessionId = launcher ? randomUUID() : 'fixture-session';
const trace = launcher ? undefined : argument;
if (launcher) {
  assert.equal(argument, 'acp');
  assert.equal(process.env.DSH_PERMISSION_MODE, 'read-only');
}
if (trace) {
  appendFileSync(trace, JSON.stringify({ fixturePid: process.pid }) + '\n');
}

setTimeout(() => process.exit(124), 15_000).unref();
let model = 'model-small';
let effort = 'medium';
let active = false;
let permissionPrompt;

function options() {
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: model,
      options: [
        { value: 'model-small', name: 'Small' },
        { value: 'model-large', name: 'Large' },
      ],
    },
    {
      id: 'reasoning_effort',
      name: 'Reasoning Effort',
      category: 'thought_level',
      type: 'select',
      currentValue: effort,
      options: [
        {
          group: 'effort',
          name: 'Effort',
          options: [
            { value: 'medium', name: 'Medium' },
            { value: 'high', name: 'High' },
          ],
        },
      ],
    },
  ];
}

function send(message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}

function result(id, value) {
  send({ id, result: value });
}

function failure(id, message) {
  send({ id, error: { code: -32603, message } });
}

function chunk(target, text, sessionUpdate = 'agent_message_chunk') {
  send({
    method: 'session/update',
    params: { sessionId: target, update: { sessionUpdate, content: { type: 'text', text } } },
  });
}

function updateOptions(target, configOptions) {
  send({
    method: 'session/update',
    params: { sessionId: target, update: { sessionUpdate: 'config_option_update', configOptions } },
  });
}

function initialize(id, params) {
  assert.equal(params.protocolVersion, 1);
  const sessionCapabilities = { close: {} };
  if (mode !== 'no-resume') {
    sessionCapabilities.resume = {};
  }

  result(id, {
    protocolVersion: 1,
    agentCapabilities: { sessionCapabilities },
    authMethods: [],
    agentInfo: { name: 'Teams ACP fixture', version: '1.0.0' },
  });
}

function open(id, params, resume) {
  assert.ok(isAbsolute(params.cwd));
  if (launcher) {
    assert.equal(params.cwd, process.cwd());
    if (resume) {
      sessionId = params.sessionId;
    }
  }
  assert.deepEqual(params.mcpServers, []);
  if (resume) {
    assert.equal(params.sessionId, sessionId);
    if (mode === 'resume-error') {
      failure(id, 'fixture resume rejected');
      return;
    }
  }

  active = true;
  result(id, resume ? { configOptions: options() } : { sessionId, configOptions: options() });
}

function checkSession(params) {
  assert.equal(params.sessionId, sessionId);
  assert.equal(active, true);
}

function setOption(id, params) {
  checkSession(params);
  if (mode === 'option-error') {
    failure(id, 'fixture invalid option');
    return;
  }
  if (params.configId === 'model') {
    assert.ok(['model-small', 'model-large'].includes(params.value));
    if (mode !== 'option-mismatch') {
      model = params.value;
    }
  } else {
    assert.equal(params.configId, 'reasoning_effort');
    assert.ok(['medium', 'high'].includes(params.value));
    effort = params.value;
  }

  result(id, { configOptions: options() });
}

function finishPrompt(id, params) {
  const text = params.prompt
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('');
  chunk(sessionId, 'fixture thought', 'agent_thought_chunk');
  chunk('unrelated-session', 'unrelated reply');
  chunk(sessionId, 'fixture: ');
  chunk(sessionId, text);

  if (mode === 'config-update') {
    const unrelatedOptions = options();
    model = 'model-large';
    effort = 'high';
    updateOptions(sessionId, options());
    updateOptions('unrelated-session', unrelatedOptions);
  }

  if (mode === 'missing-stop-reason') {
    result(id, {});
  } else if (mode === 'invalid-stop-reason') {
    result(id, { stopReason: 'unknown' });
  } else if (mode === 'nonstring-stop-reason') {
    result(id, { stopReason: 0 });
  } else if (mode === 'null-prompt-result') {
    result(id, null);
  } else if (mode.startsWith('stop-reason-')) {
    result(id, { stopReason: mode.slice('stop-reason-'.length) });
  } else {
    result(id, { stopReason: 'end_turn' });
  }
}

function prompt(id, params) {
  checkSession(params);
  if (mode === 'prompt-exit') {
    process.exitCode = 9;
    process.stdin.destroy();
    return;
  }
  if (mode === 'prompt-error') {
    failure(id, 'fixture prompt rejected');
    return;
  }
  if (mode === 'prompt-timeout') {
    return;
  }

  if (mode === 'permission') {
    permissionPrompt = { id, params };
    send({
      id: 'fixture-permission',
      method: 'session/request_permission',
      params: {
        sessionId,
        toolCall: { toolCallId: 'fixture-write', title: 'Write fixture file', kind: 'edit' },
        options: [
          { optionId: 'write-allow', name: 'Allow', kind: 'allow_once' },
          { optionId: 'write-reject', name: 'Reject', kind: 'reject_once' },
        ],
      },
    });

    return;
  }

  finishPrompt(id, params);
}

function permissionResponse(message) {
  assert.equal(message.id, 'fixture-permission');
  assert.deepEqual(message.result, { outcome: { outcome: 'cancelled' } });
  assert.ok(permissionPrompt);
  finishPrompt(permissionPrompt.id, permissionPrompt.params);
  permissionPrompt = undefined;
}

function handleRequest(message) {
  const { id, method, params } = message;
  if (id === undefined) {
    return;
  }

  switch (method) {
    case 'initialize':
      initialize(id, params);
      break;
    case 'session/new':
      open(id, params, false);
      break;
    case 'session/resume':
      open(id, params, true);
      break;
    case 'session/set_config_option':
      setOption(id, params);
      break;
    case 'session/prompt':
      prompt(id, params);
      break;
    case 'session/close':
      checkSession(params);
      active = false;
      result(id, {});
      break;
    default:
      failure(id, 'fixture unsupported method ' + method);
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const message = JSON.parse(line);
  if (trace) {
    appendFileSync(trace, JSON.stringify(message) + '\n');
  }
  if (message.method) {
    handleRequest(message);
  } else {
    permissionResponse(message);
  }
}
