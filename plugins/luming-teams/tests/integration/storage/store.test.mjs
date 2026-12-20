import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { SessionBusyError } from '../../../src/core/ports/sessions.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
import { memberInput } from '../../support/member.mjs';

const endpoint = { kind: 'deepseek-harness', entryPath: null, permissionMode: 'read-only' };

function makeBindings(directory) {
  const configuration = createConfigurationStore(directory);
  const member = configuration.createMember(memberInput());
  const otherMember = configuration.createMember(memberInput('审查官'));
  const binding = {
    key: { projectId: '项目/test', memberId: member.id },
    providerId: member.providerId,
    sessionId: 'session1',
    permissionMode: 'read-only',
  };
  const differentProject = {
    ...binding,
    key: { ...binding.key, projectId: 'other-project' },
    sessionId: 'session2',
  };
  const differentMember = {
    ...binding,
    key: { ...binding.key, memberId: otherMember.id },
    sessionId: 'session3',
  };

  return { binding, differentProject, differentMember };
}

function setup(context) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-store-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));

  return { directory, store: createSessionStore(directory), ...makeBindings(directory) };
}

async function acquireInChild(context) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-store-'));
  const store = createSessionStore(directory);
  const bindings = makeBindings(directory);
  const child = fork(new URL('./hold-lock.mjs', import.meta.url), [
    directory,
    JSON.stringify(bindings.binding),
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

  return { child, exited, store, ...bindings };
}

test('requires a registered member and that member’s configured provider for every binding', (context) => {
  const { store, binding } = setup(context);
  const unknown = { ...binding, key: { ...binding.key, memberId: 'unregistered' } };
  assert.throws(() => store.insert(unknown, endpoint), /no longer belongs/i);
  assert.throws(
    () => store.insert({ ...binding, providerId: 'other' }, endpoint),
    /no longer belongs/i,
  );
  assert.equal(store.find(unknown.key), undefined);
  assert.equal(store.find(binding.key), undefined);
  store.insert(binding, endpoint);
  assert.deepEqual(store.find(binding.key), binding);
});

test('does not associate a newly opened session with changed provider startup settings', (context) => {
  const { directory, store } = setup(context);
  const { members, provider } = createTeamConfiguration(directory);
  const first = provider.create({
    kind: 'acp',
    name: 'Local ACP',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: ['original arg', ''],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const member = members.create(memberInput('Local member', { providerId: first.id }));
  const binding = {
    key: { projectId: 'local-project', memberId: member.id },
    providerId: first.id,
    sessionId: 'local-session',
    permissionMode: 'read-only',
  };

  const updated = provider.update(first.id, first.revision, {
    settings: { ...first.settings, args: ['different arg', ''] },
  });
  assert.throws(
    () =>
      store.insert(binding, { kind: first.kind, ...first.settings, permissionMode: 'read-only' }),
    /startup settings changed/,
  );
  assert.equal(store.find(binding.key), undefined);
  store.insert(binding, { kind: updated.kind, ...updated.settings, permissionMode: 'read-only' });
  assert.deepEqual(store.find(binding.key), binding);
});

test('stores independent keys and rejects duplicate bindings without changing the original', (context) => {
  const { directory, store, binding, differentProject, differentMember } = setup(context);
  assert.equal(store.find(binding.key), undefined);
  store.insert(binding, endpoint);
  const reopened = createSessionStore(directory);
  assert.deepEqual(reopened.find(binding.key), binding);
  assert.equal(reopened.find(differentProject.key), undefined);
  assert.equal(reopened.find(differentMember.key), undefined);
  assert.throws(
    () => reopened.insert({ ...binding, sessionId: 'replacement' }, endpoint),
    /UNIQUE constraint failed: session_bindings.project_id, session_bindings.member_id/,
  );
  assert.throws(
    () => reopened.insert({ ...differentMember, sessionId: binding.sessionId }, endpoint),
    /UNIQUE constraint failed: session_bindings.provider_id, session_bindings.session_id/,
  );
  reopened.insert(differentProject, endpoint);
  reopened.insert(differentMember, endpoint);
  assert.deepEqual(store.find(binding.key), binding);
  assert.deepEqual(store.find(differentProject.key), differentProject);
  assert.deepEqual(store.find(differentMember.key), differentMember);
});

test(
  'reports a key held by another process while independent members and projects can run',
  { timeout: 15000 },
  async (context) => {
    const { child, exited, store, binding, differentProject, differentMember } =
      await acquireInChild(context);
    const denied = () => assert.fail('The occupied session must not execute.');
    await assert.rejects(store.exclusive(binding.key, denied), SessionBusyError);
    assert.deepEqual(store.find(binding.key), binding);
    await store.exclusive(differentProject.key, async () => {
      store.insert(differentProject, endpoint);
    });
    await store.exclusive(differentMember.key, async () => {
      store.insert(differentMember, endpoint);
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
    const { child, exited, store, binding } = await acquireInChild(context);
    assert.ok(child.kill());
    await exited;
    const restored = await store.exclusive(binding.key, async () => store.find(binding.key));
    assert.deepEqual(restored, binding);
  },
);

test('releases the lock if the operation rejects', async (context) => {
  const { store, binding } = setup(context);
  const fail = new Error('provider failed');
  await assert.rejects(
    store.exclusive(binding.key, async () => Promise.reject(fail)),
    fail,
  );
  const recovered = await store.exclusive(binding.key, async () => 'released');
  assert.equal(recovered, 'released');
});
