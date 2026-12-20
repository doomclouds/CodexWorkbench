import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createAcpProvider } from '../../../src/providers/acp/client.ts';

const fixtureScript = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));

async function fixture(t, promptTimeoutMs = 5000) {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-acp-task-'));
  const trace = join(cwd, 'trace.ndjson');
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const provider = createAcpProvider({
    id: 'fixture',
    command: process.execPath,
    args: [fixtureScript, 'task-controls', trace],
    controlTimeoutMs: 5000,
    promptTimeoutMs,
  });

  return {
    session: await provider.open(cwd),
    requests: () => readFileSync(trace, 'utf8').trim().split('\n').map(JSON.parse),
  };
}

test('abort before dispatch preserves cancellation without sending a model prompt', async (t) => {
  const { session, requests } = await fixture(t);
  const controller = new AbortController();
  controller.abort();
  try {
    assert.deepEqual(
      await session.prompt('must not be dispatched', {
        signal: controller.signal,
        onActivity: assert.fail,
      }),
      { text: '', stopReason: 'cancelled' },
    );
  } finally {
    await session.close();
  }

  assert.ok(!requests().some(({ method }) => method === 'session/prompt'));
  assert.ok(!requests().some(({ method }) => method === 'session/cancel'));
});

for (const [marker, reason] of [
  ['cancel-me', 'cancelled'],
  ['race', 'end_turn'],
]) {
  test('uses the real prompt result after requesting cancellation (' + marker + ')', async (t) => {
    const { session, requests } = await fixture(t);
    const controller = new AbortController();
    const text = '[[' + marker + ']]';
    try {
      const reply = await session.prompt(text, {
        signal: controller.signal,
        onActivity: (activity) => {
          if (activity.kind === 'tool_started') {
            controller.abort();
          }
        },
      });
      assert.equal(reply.stopReason, reason);
      if (reason === 'end_turn') {
        assert.equal(reply.text, 'fixture: ' + text);
      } else {
        assert.equal(reply.text, 'partial fixture reply');
      }
    } finally {
      await session.close();
    }

    const messages = requests();
    const prompt = messages.findIndex(({ method }) => method === 'session/prompt');
    const cancel = messages.findIndex(({ method }) => method === 'session/cancel');
    assert.ok(prompt >= 0);
    assert.ok(cancel > prompt);
    assert.equal(messages[cancel].id, undefined);
    assert.deepEqual(messages[cancel].params, { sessionId: session.id });
    assert.equal(messages.filter(({ method }) => method === 'session/prompt').length, 1);
    assert.equal(messages.filter(({ method }) => method === 'session/cancel').length, 1);
  });
}

test('unacknowledged cancellation rejects on timeout without retrying', async (t) => {
  const { session, requests } = await fixture(t, 400);
  const controller = new AbortController();
  const partial = [];
  try {
    await assert.rejects(
      session.prompt('[[cancel-timeout]]', {
        signal: controller.signal,
        onActivity: (activity) => {
          if (activity.kind === 'tool_started') {
            controller.abort();
          }
        },
        onPartial: (text) => partial.push(text),
      }),
    );
  } finally {
    await session.close();
  }
  assert.equal(requests().filter(({ method }) => method === 'session/prompt').length, 1);
  assert.equal(requests().filter(({ method }) => method === 'session/cancel').length, 1);
  assert.deepEqual(partial, ['partial fixture reply']);
});

test('only current-session tool starts produce a safe activity', async (t) => {
  const { session, requests } = await fixture(t);
  const controller = new AbortController();
  const toolUpdates = [];
  try {
    const reply = await session.prompt('[[tool]]', {
      signal: controller.signal,
      onActivity: (activity) => {
        if (activity.kind === 'tool_started') {
          toolUpdates.push(activity);
        }
      },
    });
    assert.deepEqual(reply, { text: 'fixture: [[tool]]', stopReason: 'end_turn' });
    assert.deepEqual(toolUpdates, [
      { kind: 'tool_started', message: '开始读取文件', toolsActive: true },
    ]);
    controller.abort();
    const next = await session.prompt('normal prompt');
    assert.equal(next.stopReason, 'end_turn');
  } finally {
    await session.close();
  }
  assert.ok(!requests().some(({ method }) => method === 'session/cancel'));
});
