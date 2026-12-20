import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSession as dispatch } from '../../../src/core/sessions/manager.ts';

const key = { projectId: 'stable-directory-id', memberId: 'A' };
const endpoint = { kind: 'deepseek-harness', entryPath: null };

function withSession(store, target, provider, operation, permissionMode = 'read-only') {
  return dispatch(store, target, () => ({
    cwd: 'P',
    provider,
    endpoint: { ...endpoint, permissionMode },
    operation,
  }));
}

function setup() {
  const events = [];
  const bindings = new Map();
  const store = {
    exclusive: (_key, run) => run(),
    find: (target) => bindings.get(target),
    insert: (binding) => bindings.set(binding.key, binding),
    replace: (_prior, binding) => bindings.set(binding.key, binding),
    assertCurrent: () => {},
  };
  const provider = {
    id: 'test',
    async open(project, prior) {
      events.push([project, prior]);
      const id = prior ?? 'session-' + events.length;

      return { id, close: async () => events.push('closed ' + id) };
    },
  };

  return { store, provider, events };
}

test('same key queues FIFO through close, independent keys can finish first', async () => {
  const { store, provider, events } = setup();
  const gate = Promise.withResolvers();
  const first = withSession(store, key, provider, async (session) => {
    assert.equal(store.find(key).sessionId, session.id);
    await gate.promise;
    throw new Error('first failed');
  });
  const second = withSession(store, key, provider, async () => events.push('second'));
  const third = withSession(store, key, provider, async () => events.push('third'));
  await withSession(store, { ...key, memberId: 'B' }, provider, async () => events.push('other'));
  assert.deepEqual(events, [['P', undefined], ['P', undefined], 'other', 'closed session-2']);
  gate.resolve();
  await assert.rejects(first, /first failed/);
  await Promise.all([second, third]);
  assert.deepEqual(events.slice(4), [
    'closed session-1',
    ['P', 'session-1'],
    'second',
    'closed session-1',
    ['P', 'session-1'],
    'third',
    'closed session-1',
  ]);
});

test('failed storage insert closes without running the operation', async () => {
  const { store, provider, events } = setup();
  store.insert = () => {
    throw new Error('disk full');
  };
  await assert.rejects(withSession(store, key, provider, assert.fail), /disk full/);
  assert.deepEqual(events, [['P', undefined], 'closed session-1']);
  assert.equal(store.find(key), undefined);
});

test('provider changes and failed or mismatched resumes leave the original binding intact', async () => {
  const { store, provider, events } = setup();
  const binding = {
    key,
    sessionId: 'original',
    providerId: provider.id,
    permissionMode: 'read-only',
  };
  store.insert(binding);
  await assert.rejects(
    withSession(store, key, { ...provider, id: 'new' }, assert.fail),
    /different provider/,
  );
  assert.deepEqual(events, []);
  provider.open = async (_project, prior) => {
    assert.equal(prior, 'original');
    throw new Error('resume failed');
  };
  await assert.rejects(withSession(store, key, provider, assert.fail), /resume failed/);
  provider.open = async () => ({ id: 'wrong', close: async () => events.push('closed') });
  await assert.rejects(withSession(store, key, provider, assert.fail), /different session/);
  assert.deepEqual(events, ['closed']);
  assert.equal(store.find(key), binding);
});

test('permission changes require a fresh session and cannot reuse the old ID', async () => {
  const { store, provider, events } = setup();
  const binding = {
    key,
    sessionId: 'original',
    providerId: provider.id,
    permissionMode: 'workspace-write',
  };
  store.insert(binding);
  provider.open = async (_cwd, previous) => {
    assert.equal(previous, undefined);
    return { id: binding.sessionId, close: async () => events.push('closed') };
  };
  await assert.rejects(
    withSession(store, key, provider, assert.fail),
    /reused a session from a different permission/,
  );
  assert.equal(store.find(key), binding);
  assert.deepEqual(events, ['closed']);
});
