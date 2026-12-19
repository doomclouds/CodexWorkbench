import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SessionBusyError } from '../../../src/core/ports/sessions.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';

const binding = {
  key: { projectId: '项目/test', memberId: 'member' },
  providerId: 'provider',
  sessionId: 'session1',
};
const differentProject = {
  ...binding,
  key: { ...binding.key, projectId: 'other-project' },
  sessionId: 'session2',
};
const differentMember = {
  ...binding,
  key: { ...binding.key, memberId: 'other-member' },
  sessionId: 'session3',
};

function setup(context) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-store-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));

  return { directory, store: createSessionStore(directory) };
}

async function acquireInChild(context) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-store-'));
  const store = createSessionStore(directory);
  const child = fork(new URL('./hold-lock.mjs', import.meta.url), [
    directory,
    JSON.stringify(binding),
  ]);
  const exited = once(child, 'exit');
  const messages = once(child, 'message');
  context.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
    }
    try {
      await exited;
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  const [ready] = await Promise.race([messages, exited]);
  assert.equal(ready, 'locked');

  return { child, exited, store };
}

test('stores independent keys and rejects duplicate bindings without changing the original', (context) => {
  const { directory, store } = setup(context);
  assert.equal(store.find(binding.key), undefined);
  store.insert(binding);
  const reopened = createSessionStore(directory);
  assert.deepEqual(reopened.find(binding.key), binding);
  assert.equal(reopened.find(differentProject.key), undefined);
  assert.equal(reopened.find(differentMember.key), undefined);
  assert.throws(() => reopened.insert({ ...binding, sessionId: 'replacement' }));
  assert.throws(() => reopened.insert({ ...differentMember, sessionId: binding.sessionId }));
  reopened.insert(differentProject);
  reopened.insert(differentMember);
  assert.deepEqual(store.find(binding.key), binding);
  assert.deepEqual(store.find(differentProject.key), differentProject);
  assert.deepEqual(store.find(differentMember.key), differentMember);
});

test(
  'reports a key held by another process while independent members and projects can run',
  { timeout: 15000 },
  async (context) => {
    const { child, exited, store } = await acquireInChild(context);
    const denied = () => assert.fail('The occupied session must not execute.');
    await assert.rejects(store.exclusive(binding.key, denied), SessionBusyError);
    assert.deepEqual(store.find(binding.key), binding);
    await store.exclusive(differentProject.key, async () => {
      store.insert(differentProject);
    });
    await store.exclusive(differentMember.key, async () => {
      store.insert(differentMember);
    });
    child.send('release');
    assert.deepEqual(await exited, [0, null]);
    const restored = await store.exclusive(binding.key, async () => store.find(binding.key));
    assert.deepEqual(restored, binding);
  },
);

test(
  'releases the key on abnormal process exit and retains the committed binding',
  { timeout: 15000 },
  async (context) => {
    const { child, exited, store } = await acquireInChild(context);
    assert.ok(child.kill());
    await exited;
    const restored = await store.exclusive(binding.key, async () => store.find(binding.key));
    assert.deepEqual(restored, binding);
  },
);

test('releases the lock if the operation rejects', async (context) => {
  const { store } = setup(context);
  const fail = new Error('provider failed');
  await assert.rejects(
    store.exclusive(binding.key, async () => Promise.reject(fail)),
    fail,
  );
  const recovered = await store.exclusive(binding.key, async () => 'released');
  assert.equal(recovered, 'released');
});
