import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { parseRequest } from '../../../src/contracts/task.ts';
import { initialTask } from '../../../src/core/tasks/lifecycle.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';

const providerId = 'deepseek-harness';
const memberInput = {
  name: '前端工程师',
  description: '改进交互',
  avatar: 'whale',
  enabled: true,
  sortOrder: 10,
  providerId,
  modelId: '["provider","model"]',
  reasoningEffort: '',
  instructions: '按项目约定完成工作。',
};
const storedBinding = {
  key: { projectId: 'project', memberId: 'member' },
  providerId,
  sessionId: 'session',
  permissionMode: 'read-only',
};
const dshEndpoint = { kind: 'deepseek-harness', entryPath: null, permissionMode: 'read-only' };

function setup(context) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-config-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));

  return {
    directory,
    store: createConfigurationStore(directory),
    databasePath: join(directory, 'bindings.sqlite'),
  };
}

function providerInput(provider) {
  return { name: provider.name, enabled: provider.enabled, settings: provider.settings };
}

function acpInput(directory, name = 'Codex ACP') {
  return {
    kind: 'acp',
    name,
    enabled: false,
    settings: {
      entryPath: join(directory, 'agent.exe'),
      args: ['--profile', 'A B', ''],
      controlTimeoutMs: 15000,
      promptTimeoutMs: 60000,
    },
  };
}

test('persists multiple independent provider identities and supports revision-bound deletion', (t) => {
  const { directory, store } = setup(t);
  const preset = store.getProvider(providerId);
  const input = acpInput(directory);
  const acp = store.createProvider(input);
  assert.match(acp.id, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
  assert.equal(acp.kind, 'acp');
  assert.deepEqual(acp.settings, input.settings);
  assert.equal(acp.revision, 1);
  assert.throws(() => store.createProvider({ ...input, name: ' Codex ACP ' }), /UNIQUE/);

  const reopened = createConfigurationStore(directory);
  assert.equal(reopened.listProviders().length, 2);
  assert.deepEqual(reopened.getProvider(acp.id), acp);
  const changed = reopened.updateProvider(acp.id, acp.revision, (current) => ({
    ...providerInput(current),
    name: 'Codex Agent',
    enabled: true,
  }));
  assert.equal(changed.id, acp.id);
  assert.equal(changed.kind, acp.kind);
  assert.equal(changed.revision, 2);
  assert.deepEqual(store.getProvider(providerId), preset);
  assert.throws(() => reopened.deleteProvider(acp.id, acp.revision), /revision conflict/i);
  reopened.deleteProvider(acp.id, changed.revision);
  assert.throws(() => store.getProvider(acp.id), /Unknown provider/);
  assert.deepEqual(store.listProviders(), [preset]);
  store.deleteProvider(preset.id, preset.revision);
  assert.deepEqual(reopened.listProviders(), []);
});

test('provider references prevent deletion and guard the launcher once task history exists', (t) => {
  const { directory, store } = setup(t);
  const acp = store.createProvider(acpInput(directory));
  const member = store.createMember({ ...memberInput, providerId: acp.id });
  assert.deepEqual(store.providerReferences(acp.id), { members: 1, bindings: 0, tasks: 0 });
  assert.deepEqual(store.memberReferences(member.id), { bindings: 0, tasks: 0 });
  assert.deepEqual(store.snapshot(member.id), { member, provider: acp });
  assert.throws(() => store.deleteProvider(acp.id, acp.revision), /existing members/i);

  const edited = store.updateProvider(acp.id, acp.revision, (current) => ({
    ...providerInput(current),
    settings: { ...current.settings, args: ['--acp'] },
  }));
  const tasks = createTaskStore(directory, 'project');
  const task = initialTask(
    'history',
    'project',
    parseRequest({
      requestId: 'task',
      memberId: member.id,
      title: 'Inspect',
      objective: 'Read',
      instructions: 'Review',
      scope: { access: 'read-only', paths: [] },
      acceptanceCriteria: [{ id: 'one', description: 'Verify' }],
    }),
    {},
  );
  tasks.create(task, () => {});
  assert.deepEqual(store.providerReferences(acp.id), { members: 1, bindings: 0, tasks: 1 });
  assert.deepEqual(store.memberReferences(member.id), { bindings: 0, tasks: 1 });
  assert.throws(
    () =>
      store.updateProvider(edited.id, edited.revision, () => ({
        ...providerInput(edited),
        settings: { ...edited.settings, args: ['--other'] },
      })),
    /existing tasks/i,
  );
  assert.throws(
    () => store.updateMember(member.id, member.revision, () => memberInput),
    /existing tasks/i,
  );
  assert.throws(() => store.deleteMember(member.id, member.revision), /existing tasks/i);
  const sessions = createSessionStore(directory);
  sessions.insert(
    {
      ...storedBinding,
      providerId: acp.id,
      key: { ...storedBinding.key, memberId: member.id },
    },
    {
      kind: edited.kind,
      entryPath: edited.settings.entryPath,
      args: edited.settings.args,
      permissionMode: 'read-only',
    },
  );
  assert.deepEqual(store.providerReferences(acp.id), { members: 1, bindings: 1, tasks: 1 });
  assert.throws(
    () =>
      store.updateProvider(edited.id, edited.revision, () => ({
        ...providerInput(edited),
        settings: { ...edited.settings, entryPath: join(directory, 'other.exe') },
      })),
    /existing session bindings/i,
  );
  const disabled = store.updateProvider(edited.id, edited.revision, () => ({
    ...providerInput(edited),
    name: 'New name',
    settings: { ...edited.settings, promptTimeoutMs: 120000 },
  }));
  assert.equal(disabled.name, 'New name');
  assert.equal(disabled.settings.promptTimeoutMs, 120000);
});

test('initializes only the built-in provider, and retains edits across instances', (context) => {
  const { directory, store, databasePath } = setup(context);
  const provider = store.getProvider(providerId);
  assert.equal(provider.id, providerId);
  assert.equal(provider.kind, providerId);
  assert.equal(provider.revision, 1);
  assert.equal(provider.enabled, true);
  assert.deepEqual(provider.settings, {
    entryPath: null,
    controlTimeoutMs: 15000,
    promptTimeoutMs: 900000,
  });
  assert.deepEqual(store.listMembers(), []);
  {
    using database = new DatabaseSync(databasePath);
    assert.equal(database.prepare('PRAGMA user_version').get().user_version, 5);
  }
  const changed = store.updateProvider(provider.id, provider.revision, () => ({
    ...providerInput(provider),
    name: '本机 DSH',
    enabled: false,
    settings: { ...provider.settings, promptTimeoutMs: 60000 },
  }));
  const reopened = createConfigurationStore(directory);
  assert.deepEqual(reopened.getProvider(providerId), changed);
  assert.equal(changed.createdAt, provider.createdAt);
  assert.equal(changed.revision, 2);
  assert.throws(
    () => reopened.updateProvider(provider.id, provider.revision, () => providerInput(provider)),
    /revision conflict/i,
  );
  assert.deepEqual(store.getProvider(providerId), changed);
});

test(
  'serializes concurrent initialization and only commits one revision across processes',
  { timeout: 15000 },
  async (context) => {
    const { directory, store } = setup(context);
    const moduleUrl = new URL('../../../src/storage/configuration/store.ts', import.meta.url).href;
    const script = `
    import { createConfigurationStore } from ${JSON.stringify(moduleUrl)};
    const [directory, name] = process.argv.slice(1);
    const store = createConfigurationStore(directory);
    const provider = store.getProvider("deepseek-harness");
    try {
      const saved = store.updateProvider(provider.id, 1, () => ({
        name, enabled: provider.enabled, settings: provider.settings
      }));
      process.stdout.write(saved.name);
    } catch (error) {
      if (!error.message.includes('revision conflict')) {
        throw error;
      }
      process.stdout.write('conflict');
    }
  `;
    const run = promisify(execFile);
    const results = await Promise.all(
      ['One', 'Two'].map((name) =>
        run(process.execPath, ['--input-type=module', '-e', script, directory, name], {
          timeout: 10000,
        }),
      ),
    );
    const replies = results.map(({ stdout }) => stdout);
    assert.equal(replies.filter((reply) => reply === 'conflict').length, 1);
    const winner = store.getProvider(providerId);
    assert.equal(winner.revision, 2);
    assert.ok(replies.includes(winner.name));
  },
);

test('stores exact member configuration, protects unique names and preserves stable identity', (context) => {
  const { directory, store } = setup(context);
  const member = store.createMember(memberInput);
  assert.match(member.id, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
  assert.equal(member.revision, 1);
  assert.equal(member.reasoningEffort, '');
  assert.throws(() => store.createMember(memberInput), /UNIQUE/);
  const renamed = store.updateMember(member.id, member.revision, () => ({
    ...memberInput,
    name: '高级前端工程师',
    enabled: false,
  }));
  assert.equal(renamed.id, member.id);
  assert.equal(renamed.createdAt, member.createdAt);
  assert.equal(renamed.revision, 2);
  const reopened = createConfigurationStore(directory);
  assert.deepEqual(reopened.getMember(member.id), renamed);
  assert.throws(() => reopened.createMember({ ...memberInput, name: renamed.name }), /UNIQUE/);
  assert.throws(
    () => reopened.updateMember(member.id, member.revision, () => memberInput),
    /revision conflict/i,
  );
  assert.throws(() => reopened.deleteMember(member.id, member.revision), /revision conflict/i);
  assert.deepEqual(store.getMember(member.id), renamed);
  const earlier = store.createMember({
    ...memberInput,
    name: '测试工程师',
    sortOrder: 1,
    reasoningEffort: null,
  });
  assert.deepEqual(store.listMembers(), [earlier, renamed]);
  assert.equal(earlier.reasoningEffort, null);
  store.deleteMember(earlier.id, earlier.revision);
  assert.deepEqual(store.listMembers(), [renamed]);
});

test('enforces provider write permission while preserving previously configured members on downgrade', (t) => {
  const { directory, store } = setup(t);
  const initial = store.getProvider(providerId);
  const draft = acpInput(directory);
  const acp = store.createProvider(draft);
  const writeInput = { ...memberInput, permissionMode: 'workspace-write' };

  assert.throws(() => store.createMember(writeInput), /does not allow workspace write access/);
  assert.throws(
    () =>
      store.createProvider({
        ...draft,
        name: 'Writable ACP',
        settings: { ...draft.settings, permissionMode: 'workspace-write' },
      }),
    /only supported by DeepSeek Harness/,
  );
  assert.throws(
    () =>
      store.updateProvider(acp.id, acp.revision, (current) => ({
        ...providerInput(current),
        settings: { ...current.settings, permissionMode: 'workspace-write' },
      })),
    /only supported by DeepSeek Harness/,
  );

  const readonly = store.createMember(memberInput);
  assert.equal(readonly.permissionMode, undefined);
  assert.throws(
    () => store.updateMember(readonly.id, readonly.revision, () => writeInput),
    /does not allow workspace write access/,
  );
  const enabled = store.updateProvider(initial.id, initial.revision, (current) => ({
    ...providerInput(current),
    settings: { ...current.settings, permissionMode: 'workspace-write' },
  }));
  const writer = store.updateMember(readonly.id, readonly.revision, () => writeInput);
  assert.equal(writer.permissionMode, 'workspace-write');
  assert.equal(
    createConfigurationStore(directory).getMember(writer.id).permissionMode,
    'workspace-write',
  );
  assert.equal(
    store.createMember({ ...writeInput, name: 'Another writer' }).permissionMode,
    'workspace-write',
  );
  assert.throws(
    () =>
      store.updateMember(writer.id, writer.revision, () => ({ ...writeInput, providerId: acp.id })),
    /does not allow workspace write access/,
  );

  store.updateProvider(enabled.id, enabled.revision, (current) => ({
    ...providerInput(current),
    settings: { ...current.settings, permissionMode: 'read-only' },
  }));
  assert.equal(store.getMember(writer.id).permissionMode, 'workspace-write');
  assert.throws(
    () => store.createMember({ ...writeInput, name: 'Denied writer' }),
    /does not allow workspace write access/,
  );
  const renamed = store.updateMember(writer.id, writer.revision, () => ({
    ...writeInput,
    name: 'Renamed writer',
  }));
  assert.equal(renamed.permissionMode, 'workspace-write');
  const demoted = store.updateMember(renamed.id, renamed.revision, () => ({
    ...memberInput,
    permissionMode: 'read-only',
  }));
  assert.equal(demoted.permissionMode, undefined);
  const moved = store.updateMember(demoted.id, demoted.revision, () => ({
    ...memberInput,
    providerId: acp.id,
  }));
  assert.equal(moved.providerId, acp.id);
  assert.equal(moved.permissionMode, undefined);
});

test('moves adjacent members with equal or sparse ordering and protects all affected revisions', (t) => {
  const { directory, store } = setup(t);
  const first = store.createMember({ ...memberInput, name: 'A', sortOrder: 0 });
  const second = store.createMember({ ...memberInput, name: 'B', sortOrder: 0 });
  const third = store.createMember({ ...memberInput, name: 'C', sortOrder: 100 });
  store.moveMember(first.id, first.revision, 'up');
  assert.deepEqual(store.listMembers(), [first, second, third]);

  store.moveMember(first.id, first.revision, 'down');
  const reopened = createConfigurationStore(directory);
  const ordered = reopened.listMembers();
  assert.deepEqual(
    ordered.map(({ id, revision, sortOrder }) => ({ id, revision, sortOrder })),
    [
      { id: second.id, revision: 2, sortOrder: 0 },
      { id: first.id, revision: 2, sortOrder: 1 },
      { id: third.id, revision: 2, sortOrder: 2 },
    ],
  );
  assert.throws(
    () => reopened.moveMember(second.id, second.revision, 'down'),
    /revision conflict/i,
  );
  assert.deepEqual(store.listMembers(), ordered);
  store.moveMember(first.id, 2, 'down');
  assert.deepEqual(
    reopened.listMembers().map(({ id }) => id),
    [second.id, third.id, first.id],
  );
  assert.equal(store.getMember(second.id).revision, 2);
});

test('requires a still-registered member before committing a new production binding', (context) => {
  const { directory, store } = setup(context);
  const sessions = createSessionStore(directory);
  const member = store.createMember(memberInput);
  const binding = { ...storedBinding, key: { ...storedBinding.key, memberId: member.id } };
  store.deleteMember(member.id, member.revision);
  assert.throws(() => sessions.insert(binding, dshEndpoint), /no longer belongs/i);
  assert.equal(sessions.find(binding.key), undefined);
  const next = store.createMember(memberInput);
  const nextBinding = { ...binding, key: { ...binding.key, memberId: next.id } };
  const paused = store.updateMember(next.id, next.revision, () => ({
    ...memberInput,
    enabled: false,
  }));
  assert.throws(
    () => sessions.insert({ ...nextBinding, providerId: 'other' }, dshEndpoint),
    /no longer belongs/i,
  );
  sessions.insert(nextBinding, dshEndpoint);
  assert.deepEqual(store.bindings(next.id), [nextBinding]);
  assert.deepEqual(store.snapshot(next.id), {
    member: paused,
    provider: store.getProvider(providerId),
  });
  assert.throws(() => store.deleteMember(next.id, paused.revision), /existing session bindings/i);
  assert.throws(
    () =>
      store.updateMember(next.id, paused.revision, () => ({ ...memberInput, providerId: 'other' })),
    /existing session bindings/i,
  );
  assert.deepEqual(sessions.find(nextBinding.key), nextBinding);
  assert.deepEqual(store.getMember(next.id), paused);
});

test('refuses an unrelated database without writing to it', (context) => {
  const { directory, store, databasePath } = setup(context);
  {
    using database = new DatabaseSync(databasePath);
    database.exec('CREATE TABLE unrelated (value TEXT)');
  }
  const original = readFileSync(databasePath);
  assert.throws(() => store.getProvider(providerId), /Unsupported Teams database/);
  assert.throws(
    () => createSessionStore(directory).find(storedBinding.key),
    /Unsupported Teams database/,
  );
  assert.deepEqual(readFileSync(databasePath), original);
});

for (const version of [0, 1, 2, 3, 99]) {
  test(
    'refuses an unsupported database version ' + version + ' without rewriting it',
    (context) => {
      const { directory, store, databasePath } = setup(context);
      {
        using database = new DatabaseSync(databasePath);
        database.exec(`
        CREATE TABLE session_bindings (
          project_id TEXT NOT NULL,
          member_id TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          session_id TEXT NOT NULL,
          PRIMARY KEY (project_id, member_id),
          UNIQUE (provider_id, session_id)
        ) STRICT;
        PRAGMA user_version = ${version}
      `);
        database
          .prepare('INSERT INTO session_bindings VALUES (?, ?, ?, ?)')
          .run(
            storedBinding.key.projectId,
            storedBinding.key.memberId,
            storedBinding.providerId,
            storedBinding.sessionId,
          );
      }
      const original = readFileSync(databasePath);
      assert.throws(
        () => store.getProvider(providerId),
        new RegExp('Unsupported Teams database schema version: ' + version),
      );
      assert.throws(
        () => createSessionStore(directory).find(storedBinding.key),
        /Unsupported Teams database schema version/,
      );
      assert.deepEqual(readFileSync(databasePath), original);
    },
  );
}

for (const [damage, mutate] of [
  ['missing table', (database) => database.exec('DROP TABLE task_events')],
  ['missing column', (database) => database.exec('ALTER TABLE task_events DROP COLUMN message')],
  [
    'missing constraint',
    (database) => {
      const { sql } = database
        .prepare("SELECT sql FROM sqlite_schema WHERE name = 'task_events'")
        .get();
      const altered = sql.replace(' CHECK (sequence >= 1)', '');
      assert.notEqual(sql, altered);
      database.exec('DROP TABLE task_events; ' + altered);
    },
  ],
]) {
  test(
    'refuses a current-version database with a ' + damage + ' without writing to it',
    (context) => {
      const { directory, store, databasePath } = setup(context);
      const provider = store.getProvider(providerId);
      {
        using database = new DatabaseSync(databasePath);
        mutate(database);
        assert.equal(database.prepare('PRAGMA user_version').get().user_version, 5);
      }
      const original = readFileSync(databasePath);
      const sessions = createSessionStore(directory);
      assert.throws(() => store.getProvider(providerId), /Unsupported Teams database schema/);
      assert.throws(
        () =>
          store.updateProvider(provider.id, provider.revision, () => ({
            ...providerInput(provider),
            name: 'Should not save',
          })),
        /Unsupported Teams database schema/,
      );
      assert.throws(() => store.createMember(memberInput), /Unsupported Teams database schema/);
      assert.throws(() => sessions.find(storedBinding.key), /Unsupported Teams database schema/);
      assert.throws(
        () => sessions.insert(storedBinding, dshEndpoint),
        /Unsupported Teams database schema/,
      );
      assert.deepEqual(readFileSync(databasePath), original);
    },
  );
}

test('refuses a damaged v4 schema without migrating or rewriting it', (context) => {
  const { store, databasePath } = setup(context);
  store.getProvider(providerId);
  {
    using database = new DatabaseSync(databasePath);
    database.exec('DROP TABLE task_messages; DROP TABLE task_events; PRAGMA user_version = 4;');
  }
  const original = readFileSync(databasePath);
  assert.throws(() => store.getProvider(providerId), /Unsupported Teams database schema/);
  assert.deepEqual(readFileSync(databasePath), original);
});

test('reads current schema without acquiring a write lock', (context) => {
  const { directory, store, databasePath } = setup(context);
  const provider = store.getProvider(providerId);
  const sessions = createSessionStore(directory);
  using writer = new DatabaseSync(databasePath);
  writer.exec('BEGIN IMMEDIATE');
  try {
    assert.deepEqual(store.getProvider(providerId), provider);
    assert.equal(sessions.find(storedBinding.key), undefined);
  } finally {
    writer.exec('ROLLBACK');
  }
});
