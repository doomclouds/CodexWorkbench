import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createMemberRunner } from '../../../src/bootstrap/sessions.ts';
import { createAcpProvider, testAcpConnection } from '../../../src/providers/acp/client.ts';
import { bindProject } from '../../../src/storage/projects.ts';
import { memberInput } from '../../support/member.mjs';

const script = fileURLToPath(new URL('./member-channel-agent.mjs', import.meta.url));

function fixture(t, mode = 'http') {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-member-acp-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const command = {
    id: 'fixture',
    command: process.execPath,
    args: [script, mode],
    controlTimeoutMs: 5000,
    promptTimeoutMs: 10000,
  };

  return {
    cwd,
    command,
    trace: () => readFileSync(join(cwd, 'trace.ndjson'), 'utf8').trim().split('\n').map(JSON.parse),
  };
}

function memberObserver() {
  const controller = new AbortController();
  const available = [];
  const reports = [];
  const exchanges = [];
  const observer = {
    signal: controller.signal,
    channel: {
      signal: controller.signal,
      async exchange(input) {
        exchanges.push(input);
        return { messages: [] };
      },
      reportPlan: (text) => reports.push(text),
      setAvailable: (value) => available.push(value),
    },
    start() {},
    connecting() {},
    opening() {},
    configuring() {},
    dispatch() {},
    completed() {},
  };

  return { observer, available, reports, exchanges, controller };
}

for (const kind of ['acp', 'deepseek-harness']) {
  test(`${kind} task entry declares an authenticated HTTP MCP on new and resume only`, async (t) => {
    const { cwd, command, trace } = fixture(t);
    const configuration = createTeamConfiguration(cwd);
    const provider = configuration.provider.create({
      name: 'Member channel fixture',
      kind,
      enabled: true,
      settings: {
        entryPath: kind === 'acp' ? command.command : script,
        ...(kind === 'acp' ? { args: command.args } : {}),
        controlTimeoutMs: command.controlTimeoutMs,
        promptTimeoutMs: command.promptTimeoutMs,
      },
    });
    const member = configuration.members.create(
      memberInput('通信成员', { providerId: provider.id }),
    );
    const runner = createMemberRunner({ directory: cwd });
    const target = { project: bindProject(cwd), memberId: member.id };
    for (let i = 0; i < 2; i++) {
      const { observer, available, exchanges, reports } = memberObserver();
      const result = await runner.prompt(target, 'work', observer);
      assert.equal(result.reply.text, 'fixture completed');
      assert.deepEqual(available, [false, true, false]);
      assert.equal(exchanges.length, 1);
      assert.equal(reports.length, 4);
      assert.match(reports[0], /待处理 Inspect the implementation/u);
      assert.match(reports[1], /进行中 Inspect the implementation/u);
      assert.equal(reports[2], '## Review the results');
      assert.match(reports[3], /计划已移除/u);
      assert.ok(reports.every((report) => !/hidden thought|private tool/u.test(report)));
    }
    await runner.inspect(target);
    await runner.prompt(target, 'legacy unobserved prompt');
    assert.deepEqual(trace(), [
      { method: 'initialize', plans: true },
      { method: 'session/new', mounts: 1 },
      { method: 'initialize', plans: true },
      { method: 'session/resume', mounts: 1 },
      { method: 'initialize', plans: false },
      { method: 'session/resume', mounts: 0 },
      { method: 'initialize', plans: false },
      { method: 'session/resume', mounts: 0 },
    ]);
  });
}

for (const mode of ['missing', 'false']) {
  test(`an agent with ${mode} HTTP support still executes a task`, async (t) => {
    const { cwd, command, trace } = fixture(t, mode);
    const provider = createAcpProvider(command, assert.fail);
    const { observer, available, reports } = memberObserver();
    const session = await provider.open(cwd, undefined, observer);
    try {
      assert.equal((await session.prompt('work', observer)).stopReason, 'end_turn');
    } finally {
      await session.close();
    }
    assert.deepEqual(available, [false]);
    assert.ok(reports.length > 0);
    assert.deepEqual(trace(), [
      { method: 'initialize', plans: true },
      { method: 'session/new', mounts: 0 },
    ]);
  });
}

test('diagnostics initialize and open without a member bridge or plan capability', async (t) => {
  const { cwd, command, trace } = fixture(t);
  await testAcpConnection(command, cwd);
  const session = await createAcpProvider(command, assert.fail).open(cwd);
  await session.close();
  assert.deepEqual(trace(), [
    { method: 'initialize', plans: false },
    { method: 'initialize', plans: false },
    { method: 'session/new', mounts: 0 },
  ]);
});

function bridgeFactory() {
  let opened = 0;
  let closed = 0;
  return {
    open: async () => {
      opened++;
      return {
        url: 'http://127.0.0.1:1234/mcp',
        token: 'fixture-only',
        async close() {
          closed++;
        },
      };
    },
    assertClosed() {
      assert.equal(opened, 1);
      assert.equal(closed, 1);
    },
  };
}

for (const mode of ['fail-open', 'fail-resume', 'fail-close']) {
  test(`releases the task MCP bridge after ${mode}`, async (t) => {
    const { cwd, command } = fixture(t, mode);
    const bridge = bridgeFactory();
    const provider = createAcpProvider(command, bridge.open);
    const { observer, available } = memberObserver();
    if (mode === 'fail-close') {
      const session = await provider.open(cwd, undefined, observer);
      await assert.rejects(session.close());
      assert.deepEqual(available, [false, true, false]);
    } else {
      await assert.rejects(
        provider.open(cwd, mode === 'fail-resume' ? 'prior-session' : undefined, observer),
      );
      assert.ok(!available.includes(true));
    }
    bridge.assertClosed();
  });
}

test('cancelling a member prompt revokes its MCP bridge before the prompt finishes', async (t) => {
  const { cwd, command } = fixture(t, 'cancel');
  const bridge = bridgeFactory();
  const provider = createAcpProvider(command, bridge.open);
  const { observer, available, controller } = memberObserver();
  const session = await provider.open(cwd, undefined, observer);
  observer.channel.reportPlan = () => controller.abort();
  try {
    const result = await session.prompt('cancel', observer);
    assert.equal(result.stopReason, 'cancelled');
    assert.equal(available.at(-1), false);
    bridge.assertClosed();
  } finally {
    await session.close();
  }
  bridge.assertClosed();
});
