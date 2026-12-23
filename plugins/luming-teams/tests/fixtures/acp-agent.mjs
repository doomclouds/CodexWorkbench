import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';

const [mode = 'normal', argument, patchFlag, patchPath] = process.argv.slice(2);
const launcher = mode === '--profile';
let probe = false;
let credentialsReady = true;
let sessionId = launcher ? randomUUID() : 'fixture-session';
const sessionIds = new Map([
  ['session-id-malformed', 'x\uD800'],
  ['session-id-number', 42],
  ['session-id-missing', undefined],
  ['session-id-null', null],
  ['session-id-blank', '   '],
  ['session-id-unicode', '  会话😄/\u0000第二段  '],
]);

if (sessionIds.has(mode)) {
  sessionId = sessionIds.get(mode);
}
const phaseTrace = process.env.LUMING_ACP_FIXTURE_PHASE_TRACE;
let trace = launcher ? phaseTrace : argument;
if (launcher) {
  assert.equal(argument, 'acp');
  assert.equal(patchFlag, '--patch');
  assert.ok(isAbsolute(patchPath));
  const patch = JSON.parse(readFileSync(patchPath, 'utf8'));
  if (process.env.LUMING_ACP_FIXTURE_CREDENTIALS === 'delayed') {
    credentialsReady =
      patch.find((row) => row.id === 'acp')?.inject.includes('credentials') ?? false;
  }
  const permissionMode = process.env.DSH_PERMISSION_MODE;
  assert.ok(['read-only', 'workspace-write'].includes(permissionMode));
  assert.equal(patch.find((row) => row.id === 'sandbox-policy').config.mode, permissionMode);
  assert.equal(patch.find((row) => row.id === 'approval').config.policy, 'ask');
  assert.deepEqual(patch.find((row) => row.id === 'permission').config, {
    defaultPreset: permissionMode,
    presets: {
      'read-only': { sandbox: 'read-only', approval: 'ask' },
      'workspace-write': { sandbox: 'workspace-write', approval: 'ask' },
    },
  });
  const persistence = patch.find((row) => row.id === 'session-persistence-jsonl');
  if (persistence) {
    probe = true;
    const root = persistence.config.root;
    assert.ok(isAbsolute(root));
    mkdirSync(root, { recursive: true });
    trace = join(root, 'trace.ndjson');
  }
  const permissionsTrace = process.env.LUMING_ACP_FIXTURE_PERMISSION_TRACE;
  if (permissionsTrace) {
    appendFileSync(permissionsTrace, JSON.stringify({ permissionMode, patchPath }) + '\n');
  }
}
if (trace) {
  appendFileSync(trace, JSON.stringify({ fixturePid: process.pid }) + '\n');
}

const timeout = Number(process.env.LUMING_ACP_FIXTURE_TIMEOUT_MS ?? 15_000);
assert.ok(Number.isSafeInteger(timeout) && timeout > 0);
setTimeout(() => process.exit(124), timeout).unref();
const httpMcp = process.env.LUMING_ACP_FIXTURE_HTTP_MCP === '1';
let model = 'model-small';
let effort = 'medium';
let active = false;
let permissionPrompt;
let taskPrompt;

function effortOptions() {
  if (probe && model === 'model-large') {
    return [
      { value: '', name: 'Provider default' },
      { value: 'max', name: 'Max' },
    ];
  }

  return [
    { value: 'medium', name: 'Medium' },
    { value: 'high', name: 'High' },
  ];
}

function options() {
  return [
    {
      id: 'model',
      name: 'Model',
      category: mode === 'misleading-model-option' ? 'mode' : 'model',
      type: 'select',
      currentValue: model,
      options: [
        { value: 'model-small', name: 'Small' },
        ...(credentialsReady ? [{ value: 'model-large', name: 'Large' }] : []),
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
          options: effortOptions(),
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

function releasePhase(phase, respond) {
  if (!phaseTrace) {
    respond();
    return;
  }

  const timer = setInterval(() => {
    if (existsSync(phaseTrace + '.' + phase)) {
      clearInterval(timer);
      respond();
    }
  }, 10);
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

function toolCall(target, call = {}) {
  send({
    method: 'session/update',
    params: {
      sessionId: target,
      update: {
        sessionUpdate: 'tool_call',
        toolCallId: 'synthetic-read',
        title: 'Fixture internal tool contents',
        kind: 'read',
        ...call,
      },
    },
  });
}

function toolResult(target, toolCallId, status) {
  send({
    method: 'session/update',
    params: {
      sessionId: target,
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId,
        status,
        content: [{ type: 'content', content: { type: 'text', text: 'SECRET tool output' } }],
      },
    },
  });
}

function finishActivityPrompt(id) {
  chunk(sessionId, 'SECRET thought chunk', 'agent_thought_chunk');
  chunk(sessionId, 'another SECRET thought fragment', 'agent_thought_chunk');
  toolCall('unrelated-session', { toolCallId: 'foreign', title: 'edit' });
  const first = {
    toolCallId: 'SECRET first id',
    title: 'read',
    kind: 'other',
    status: 'in_progress',
    rawInput: { file_path: 'C:\\SECRET directory\\参考.ts', query: 'SECRET extra argument' },
  };
  toolCall(sessionId, first);
  toolCall(sessionId, {
    toolCallId: 'SECRET second id',
    title: 'pwsh',
    kind: 'other',
    status: 'in_progress',
    rawInput: { command: 'SECRET command', file_path: 'unexpected.txt' },
  });
  toolCall(sessionId, first);
  toolResult(sessionId, 'SECRET second id', 'completed');
  toolResult(sessionId, 'SECRET second id', 'completed');
  toolResult(sessionId, 'unknown', 'failed');
  toolResult(sessionId, 'SECRET first id', 'failed');
  toolCall(sessionId, {
    toolCallId: 'SECRET third id',
    title: 'SECRET unsupported title',
    kind: 'other',
    rawInput: { file_path: 'do-not-show.txt' },
  });
  toolResult(sessionId, 'SECRET third id', 'completed');
  toolCall(sessionId, {
    toolCallId: 'SECRET fourth id',
    title: 'read',
    kind: 'other',
    rawInput: { file_path: 'https://example.com/SECRET.txt?key=SECRET' },
  });
  toolResult(sessionId, 'SECRET fourth id', 'failed');
  chunk(sessionId, 'SECRET thought after tools', 'agent_thought_chunk');
  chunk(sessionId, 'fixture delivery ');
  chunk(sessionId, 'after activities');
  result(id, { stopReason: 'end_turn' });
}

function initialize(id, params) {
  assert.equal(params.protocolVersion, 1);
  const sessionCapabilities = { close: {} };
  if (mode !== 'no-resume') {
    sessionCapabilities.resume = {};
  }

  releasePhase('initialize', () =>
    result(id, {
      protocolVersion: 1,
      agentCapabilities: {
        sessionCapabilities,
        ...(httpMcp ? { mcpCapabilities: { http: true } } : {}),
      },
      authMethods: [],
      agentInfo: { name: 'Teams ACP fixture', version: '1.0.0' },
    }),
  );
}

function open(id, params, resume) {
  assert.ok(isAbsolute(params.cwd));
  if (launcher) {
    assert.equal(realpathSync(params.cwd), realpathSync(process.cwd()));
    if (resume) {
      sessionId = params.sessionId;
    }
  }
  if (httpMcp && params.mcpServers.length !== 0) {
    assert.equal(params.mcpServers.length, 1);
    assert.equal(params.mcpServers[0].type, 'http');
  } else {
    assert.deepEqual(params.mcpServers, []);
  }
  if (resume) {
    assert.equal(params.sessionId, sessionId);
    if (mode === 'resume-error') {
      failure(id, 'fixture resume rejected');
      return;
    }
  }

  active = true;
  if (mode === 'invalid-options') {
    result(id, { sessionId, configOptions: '' });
    return;
  }
  if (mode === 'new-delay') {
    setTimeout(() => result(id, { sessionId, configOptions: options() }), 250);
  } else {
    releasePhase('open', () =>
      result(id, resume ? { configOptions: options() } : { sessionId, configOptions: options() }),
    );
  }
}

function checkSession(params) {
  assert.equal(params.sessionId, sessionId);
  assert.equal(active, true);
}

function setOption(id, params) {
  checkSession(params);
  if (mode === 'option-rejected') {
    send({ id, error: { code: -32602, message: 'fixture invalid option' } });
    return;
  }
  if (mode === 'option-auth') {
    send({ id, error: { code: -32000, message: 'fixture authentication required' } });
    return;
  }
  if (mode === 'option-error') {
    failure(id, 'fixture invalid option');
    return;
  }
  if (mode === 'option-duplicate') {
    const configOptions = options();
    result(id, { configOptions: [...configOptions, configOptions[0]] });
    return;
  }
  if (mode === 'option-ambiguous') {
    const configOptions = options();
    result(id, { configOptions: [...configOptions, { ...configOptions[0], id: 'other-model' }] });
    return;
  }
  if (mode === 'option-missing-response') {
    result(id, {});
    return;
  }
  if (mode === 'option-missing-selector') {
    result(id, { configOptions: options().slice(1) });
    return;
  }
  if (mode === 'option-invalid-current') {
    const configOptions = options();
    configOptions[0].currentValue = 42;
    result(id, { configOptions });
    return;
  }
  if (mode === 'option-invalid-choice') {
    const configOptions = options();
    configOptions[0].options[0].value = 42;
    result(id, { configOptions });
    return;
  }
  if (mode === 'option-invalid-choices') {
    const configOptions = options();
    configOptions[0].options = '';
    result(id, { configOptions });
    return;
  }
  if (params.configId === 'model') {
    assert.ok(['model-small', 'model-large'].includes(params.value));
    if (mode !== 'option-mismatch') {
      model = params.value;
      if (probe && model === 'model-large') {
        effort = '';
      }
    }
  } else {
    assert.equal(params.configId, 'reasoning_effort');
    assert.ok(['medium', 'high'].includes(params.value));
    effort = params.value;
  }

  result(id, { configOptions: options() });
}

function promptText(params) {
  return params.prompt
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('');
}

function finishPrompt(id, params) {
  const text = promptText(params);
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

function handleTaskPrompt(id, params) {
  const text = promptText(params);
  const marker =
    /\[\[(cancel-me|cancel-timeout|race|exit|tool|activity|limited|empty|refuse)\]\]/u.exec(
      text,
    )?.[1];

  switch (marker) {
    case 'cancel-me':
    case 'cancel-timeout':
      chunk(sessionId, 'fixture thought', 'agent_thought_chunk');
      chunk('unrelated-session', 'unrelated reply');
      chunk(sessionId, 'partial fixture reply');
      taskPrompt = { id, params, marker };
      toolCall(sessionId);
      return true;
    case 'race':
      chunk(sessionId, 'private thought', 'agent_thought_chunk');
      toolCall(sessionId, { title: 'grep', toolCallId: 'scan' });
      toolResult(sessionId, 'scan', 'completed');
      taskPrompt = { id, params, marker };
      toolCall(sessionId, {
        title: 'read',
        rawInput: { file_path: 'src/core/tasks/execution.ts' },
      });

      return true;
    case 'exit':
      chunk(sessionId, 'fixture thought', 'agent_thought_chunk');
      chunk('unrelated-session', 'unrelated reply');
      chunk(sessionId, 'partial fixture reply');
      process.exitCode = 9;
      process.stdin.destroy();
      return true;
    case 'tool':
      toolCall('unrelated-session');
      toolCall(sessionId);
      finishPrompt(id, params);
      return true;
    case 'activity':
      finishActivityPrompt(id);
      return true;
    case 'limited':
      chunk(sessionId, 'partial fixture reply');
      result(id, { stopReason: 'max_tokens' });
      return true;
    case 'empty':
      result(id, { stopReason: 'end_turn' });
      return true;
    case 'refuse':
      chunk(sessionId, 'fixture refusal');
      result(id, { stopReason: 'refusal' });
      return true;
    case undefined:
    default:
      return false;
  }
}

function prompt(id, params) {
  assert.equal(probe, false, 'Diagnostics must never send a model prompt.');
  checkSession(params);
  if ((launcher || mode === 'task-controls') && handleTaskPrompt(id, params)) {
    return;
  }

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

  if (mode === 'prompt-stream-timeout') {
    chunk(sessionId, 'active');
    setInterval(() => chunk(sessionId, 'active'), 30).unref();
    return;
  }

  if (mode === 'prompt-delay') {
    setTimeout(() => finishPrompt(id, params), 2200);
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

  releasePhase('prompt', () => finishPrompt(id, params));
}

function permissionResponse(message) {
  assert.equal(message.id, 'fixture-permission');
  assert.deepEqual(message.result, { outcome: { outcome: 'cancelled' } });
  assert.ok(permissionPrompt);
  finishPrompt(permissionPrompt.id, permissionPrompt.params);
  permissionPrompt = undefined;
}

function cancel(params) {
  checkSession(params);
  if (!taskPrompt || taskPrompt.marker === 'cancel-timeout') {
    return;
  }

  if (taskPrompt.marker === 'race') {
    finishPrompt(taskPrompt.id, taskPrompt.params);
  } else {
    result(taskPrompt.id, { stopReason: 'cancelled' });
  }

  taskPrompt = undefined;
}

function handleRequest(message) {
  const { id, method, params } = message;
  if (id === undefined) {
    if (method === 'session/cancel') {
      cancel(params);
    }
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
