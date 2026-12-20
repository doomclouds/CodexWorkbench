import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { createAcpProvider, testAcpConnection } from '../../../src/providers/acp/client.ts';
import { configure } from '../../../src/providers/acp/provider.ts';
import { memberInput } from '../../support/member.mjs';

const fixtureScript = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
const fixtureSessionId = 'fixture-session';

test('applies model and effort through the adapter’s actual config IDs', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-categorized-acp-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const provider = createAcpProvider({
    id: 'categorized',
    command: process.execPath,
    args: [fileURLToPath(new URL('./categorized-agent.mjs', import.meta.url))],
    controlTimeoutMs: 5000,
  });
  const session = await provider.open(cwd);
  try {
    await configure(session, { model: 'b', reasoningEffort: 'high' });
    assert.deepEqual(
      session.options.map(({ id, currentValue }) => [id, currentValue]),
      [
        ['model', 'b'],
        ['reasoning_effort', 'high'],
      ],
    );
  } finally {
    await session.close();
  }
});

function fixture(t, mode = 'normal', timeouts = { controlTimeoutMs: 5000, promptTimeoutMs: 5000 }) {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-acp-'));
  const trace = join(cwd, 'trace.ndjson');
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  function messages() {
    return readFileSync(trace, 'utf8').trim().split('\n').map(JSON.parse);
  }

  function requests() {
    return messages().filter((message) => message.method);
  }

  const command = {
    id: 'fixture',
    command: process.execPath,
    args: [fixtureScript, mode, trace],
    ...timeouts,
  };
  const provider = createAcpProvider(command);

  return { command, provider, cwd, messages, requests };
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') {
      throw error;
    }

    return false;
  }
}

async function assertExited(messages) {
  const pids = messages()
    .filter((message) => message.fixturePid)
    .map((message) => message.fixturePid);
  assert.ok(pids.length);
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && pids.some(isRunning)) {
    await delay(25);
  }

  assert.equal(pids.some(isRunning), false);
}

test('does not send a model selection through a selector categorized as mode', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'misleading-model-option');
  const session = await provider.open(cwd);
  try {
    await assert.rejects(
      configure(session, { model: 'model-large' }),
      /Unavailable ACP configuration value for model/,
    );
  } finally {
    await session.close();
  }

  assert.ok(!requests().some((message) => message.method === 'session/set_config_option'));
  await assertExited(messages);
});

function configuredMember(cwd, command) {
  const { provider, members } = createTeamConfiguration(cwd);
  const local = provider.create({
    name: 'Local identity fixture',
    kind: 'acp',
    enabled: true,
    settings: {
      entryPath: command.command,
      args: command.args,
      controlTimeoutMs: command.controlTimeoutMs,
      promptTimeoutMs: command.promptTimeoutMs,
    },
  });
  const member = members.create(memberInput('Session identity reviewer', { providerId: local.id }));
  const target = { project: cwd, memberId: member.id };

  return { members, target, sessions: createTeamSessions({ directory: cwd }) };
}

for (const mode of [
  'session-id-malformed',
  'session-id-number',
  'session-id-missing',
  'session-id-null',
  'session-id-blank',
]) {
  test('rejects invalid ACP session IDs before persisting a binding (' + mode + ')', async (t) => {
    const { command, cwd, requests, messages } = fixture(t, mode);
    const { members, target, sessions } = configuredMember(cwd, command);
    await assert.rejects(sessions.inspect(target), /Invalid ACP session ID/);
    assert.deepEqual(members.bindings(target.memberId), []);
    assert.deepEqual(
      requests().map((message) => message.method),
      ['initialize', 'session/new'],
    );
    await assertExited(messages);
  });
}

test('preserves a valid opaque ACP session ID across binding and resume', async (t) => {
  const { command, cwd, messages, requests } = fixture(t, 'session-id-unicode');
  const { members, target, sessions } = configuredMember(cwd, command);
  const first = await sessions.inspect(target);
  assert.equal(first.binding.sessionId, '  会话😄/\u0000第二段  ');
  assert.deepEqual(members.bindings(target.memberId), [first.binding]);

  const second = await createTeamSessions({ directory: cwd }).prompt(target, 'resume');
  assert.deepEqual(second.binding, first.binding);
  assert.equal(
    requests().find((message) => message.method === 'session/resume').params.sessionId,
    first.binding.sessionId,
  );
  assert.ok(second.reply.text.endsWith('resume'));
  await assertExited(messages);
});

test('ACP opens, finds grouped options, prompts, resumes and releases independent processes', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t);
  const first = await provider.open(cwd);
  try {
    assert.equal(first.id, fixtureSessionId);
    const model = first.options.find((option) => option.id === 'model');
    const effort = first.options.find((option) => option.id === 'reasoning_effort');
    assert.equal(model.currentValue, 'model-small');
    assert.deepEqual(model.choices, [
      { value: 'model-small', name: 'Small' },
      { value: 'model-large', name: 'Large' },
    ]);
    assert.equal(effort.currentValue, 'medium');
    assert.ok(effort.choices.some((choice) => choice.value === 'high' && choice.name === 'High'));

    await first.setOption('model', 'model-large');
    await first.setOption('reasoning_effort', 'high');
    assert.equal(first.options.find((option) => option.id === 'model').currentValue, 'model-large');
    assert.equal(
      first.options.find((option) => option.id === 'reasoning_effort').currentValue,
      'high',
    );

    const delivery = await first.prompt('first prompt');
    assert.equal(delivery.text, 'fixture: first prompt');
    assert.equal(delivery.stopReason, 'end_turn');
  } finally {
    await first.close();
  }

  const second = await provider.open(cwd, first.id);
  try {
    assert.equal(second.id, fixtureSessionId);
    const delivery = await second.prompt('恢复后的回复');
    assert.equal(delivery.text, 'fixture: 恢复后的回复');
    assert.equal(delivery.stopReason, 'end_turn');
  } finally {
    await second.close();
  }

  const received = requests();
  assert.deepEqual(
    received.map((message) => message.method),
    [
      'initialize',
      'session/new',
      'session/set_config_option',
      'session/set_config_option',
      'session/prompt',
      'session/close',
      'initialize',
      'session/resume',
      'session/prompt',
      'session/close',
    ],
  );
  const create = received.find((message) => message.method === 'session/new');
  const resume = received.find((message) => message.method === 'session/resume');
  assert.equal(create.params.cwd, cwd);
  assert.deepEqual(create.params.mcpServers, []);
  assert.equal(resume.params.cwd, cwd);
  assert.equal(resume.params.sessionId, first.id);
  assert.deepEqual(resume.params.mcpServers, []);
  assert.equal(messages().filter((message) => message.fixturePid).length, 2);
  await assertExited(messages);
});

test('missing resume capability rejects without new session or prompt', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'no-resume');
  await assert.rejects(provider.open(cwd, fixtureSessionId));
  assert.deepEqual(
    requests().map((message) => message.method),
    ['initialize'],
  );
  await assertExited(messages);
});

test('connection check initializes, reports capabilities and releases the process without opening a session', async (t) => {
  const { command, cwd, requests, messages } = fixture(t);
  assert.deepEqual(await testAcpConnection(command, cwd), {
    protocolVersion: 1,
    canResume: true,
    canClose: true,
  });
  assert.deepEqual(
    requests().map((message) => message.method),
    ['initialize'],
  );
  await assertExited(messages);
});

test('connection check reports missing long-lived capabilities without opening a session', async (t) => {
  const { command, cwd, requests, messages } = fixture(t, 'no-resume');
  await assert.rejects(testAcpConnection(command, cwd), /require ACP resume and close/);
  assert.deepEqual(
    requests().map((message) => message.method),
    ['initialize'],
  );
  await assertExited(messages);
});

test('a prompt may outlast a control timeout when its own deadline permits it', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'prompt-delay', {
    controlTimeoutMs: 2000,
    promptTimeoutMs: 6000,
  });
  const session = await provider.open(cwd);
  try {
    assert.equal((await session.prompt('longer prompt')).text, 'fixture: longer prompt');
  } finally {
    await session.close();
  }

  assert.equal(requests().filter((message) => message.method === 'session/prompt').length, 1);
  await assertExited(messages);
});

test('control calls can outlast the prompt timeout', async (t) => {
  const { provider, cwd, messages } = fixture(t, 'new-delay', {
    controlTimeoutMs: 5000,
    promptTimeoutMs: 100,
  });
  const session = await provider.open(cwd);
  await session.close();
  await assertExited(messages);
});

test('failed resume preserves the requested session id without new session', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'resume-error');
  await assert.rejects(provider.open(cwd, fixtureSessionId));
  assert.deepEqual(
    requests().map((message) => message.method),
    ['initialize', 'session/resume'],
  );
  assert.equal(requests()[1].params.sessionId, fixtureSessionId);
  await assertExited(messages);
});

for (const mode of ['option-error', 'option-mismatch']) {
  test('rejects unconfirmed option change (' + mode + ')', async (t) => {
    const { provider, cwd, requests, messages } = fixture(t, mode);
    const session = await provider.open(cwd);
    try {
      await assert.rejects(session.setOption('model', 'model-large'));
      assert.equal(
        session.options.find((option) => option.id === 'model').currentValue,
        'model-small',
      );
    } finally {
      await session.close();
    }

    assert.equal(
      requests().filter((message) => message.method === 'session/set_config_option').length,
      1,
    );
    assert.ok(!requests().some((message) => message.method === 'session/prompt'));
    await assertExited(messages);
  });
}

test('denies unsolicited permission grant and collects only the active agent reply', async (t) => {
  const { provider, cwd, messages } = fixture(t, 'permission');
  const session = await provider.open(cwd);
  try {
    const delivery = await session.prompt('review project');
    assert.equal(delivery.text, 'fixture: review project');
    const permission = messages().find((message) => message.id === 'fixture-permission');
    assert.deepEqual(permission.result, { outcome: { outcome: 'cancelled' } });
  } finally {
    await session.close();
  }

  await assertExited(messages);
});

test('applies configuration updates only from the active session', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'config-update');
  const session = await provider.open(cwd);
  try {
    assert.equal(
      session.options.find((option) => option.id === 'model').currentValue,
      'model-small',
    );
    const delivery = await session.prompt('configure update');
    assert.equal(delivery.text, 'fixture: configure update');
    assert.equal(
      session.options.find((option) => option.id === 'model').currentValue,
      'model-large',
    );
    assert.equal(
      session.options.find((option) => option.id === 'reasoning_effort').currentValue,
      'high',
    );
    await session.setOption('model', 'model-small');
    assert.equal(
      session.options.find((option) => option.id === 'model').currentValue,
      'model-small',
    );
  } finally {
    await session.close();
  }

  const changed = requests().filter((message) => message.method === 'session/set_config_option');
  assert.equal(changed.length, 1);
  assert.equal(changed[0].params.value, 'model-small');
  await assertExited(messages);
});

for (const mode of [
  'missing-stop-reason',
  'invalid-stop-reason',
  'nonstring-stop-reason',
  'null-prompt-result',
]) {
  test('rejects malformed prompt response without retry (' + mode + ')', async (t) => {
    const { provider, cwd, requests, messages } = fixture(t, mode);
    const session = await provider.open(cwd);
    try {
      await assert.rejects(session.prompt('do not repeat'), /Invalid ACP prompt stop reason/);
    } finally {
      await session.close();
    }

    assert.equal(requests().filter((message) => message.method === 'session/prompt').length, 1);
    assert.equal(requests().filter((message) => message.method === 'session/new').length, 1);
    await assertExited(messages);
  });
}

for (const reason of ['end_turn', 'max_tokens', 'max_turn_requests', 'refusal', 'cancelled']) {
  test('preserves ACP stop reason (' + reason + ')', async (t) => {
    const { provider, cwd, messages } = fixture(t, 'stop-reason-' + reason);
    const session = await provider.open(cwd);
    try {
      const delivery = await session.prompt('stop reason');
      assert.equal(delivery.stopReason, reason);
    } finally {
      await session.close();
    }

    await assertExited(messages);
  });
}

test('failed prompt propagates the protocol failure without retry', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'prompt-error');
  const session = await provider.open(cwd);
  try {
    await assert.rejects(session.prompt('do not repeat'), { code: 'provider_request_failed' });
  } finally {
    await session.close();
  }

  assert.equal(requests().filter((message) => message.method === 'session/prompt').length, 1);
  assert.equal(requests().filter((message) => message.method === 'session/new').length, 1);
  await assertExited(messages);
});

for (const mode of ['prompt-exit', 'prompt-timeout']) {
  test('failed connection rejects its pending prompt (' + mode + ')', async (t) => {
    const { provider, cwd, requests, messages } = fixture(t, mode, {
      controlTimeoutMs: 5000,
      promptTimeoutMs: 1500,
    });
    const session = await provider.open(cwd);
    try {
      await assert.rejects(session.prompt('interrupted prompt'), {
        code: mode === 'prompt-exit' ? 'provider_disconnected' : 'provider_timeout',
      });
    } finally {
      try {
        await session.close();
      } catch (error) {
        assert.ok(error instanceof Error);
      }
    }

    assert.equal(requests().filter((message) => message.method === 'session/prompt').length, 1);
    assert.equal(requests().filter((message) => message.method === 'session/new').length, 1);
    await assertExited(messages);
  });
}

test('ongoing current-session updates do not extend the prompt total deadline', async (t) => {
  const { provider, cwd, requests, messages } = fixture(t, 'prompt-stream-timeout', {
    controlTimeoutMs: 5000,
    promptTimeoutMs: 600,
  });
  const session = await provider.open(cwd);
  const partial = [];
  try {
    await assert.rejects(
      session.prompt('interrupted prompt', {
        signal: new AbortController().signal,
        onPartial: (text) => partial.push(text),
      }),
      { code: 'provider_timeout', timeoutMs: 600 },
    );
  } finally {
    await session.close();
  }
  assert.match(partial[0], /activeactive/u);
  assert.equal(requests().filter(({ method }) => method === 'session/prompt').length, 1);
  await assertExited(messages);
});
