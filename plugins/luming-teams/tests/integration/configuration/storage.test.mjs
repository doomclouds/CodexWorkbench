import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';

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
};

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

test('initializes only the built-in provider, and retains edits across instances', (context) => {
  const { directory, store, databasePath } = setup(context);
  const provider = store.getProvider();
  assert.equal(provider.id, providerId);
  assert.equal(provider.kind, providerId);
  assert.equal(provider.revision, 1);
  assert.equal(provider.enabled, true);
  assert.deepEqual(provider.settings, {
    entryPath: null,
    controlTimeoutMs: 15000,
    promptTimeoutMs: 180000,
  });
  assert.deepEqual(store.listMembers(), []);
  {
    using database = new DatabaseSync(databasePath);
    assert.equal(database.prepare('PRAGMA user_version').get().user_version, 2);
  }
  const changed = store.updateProvider(
    {
      ...providerInput(provider),
      name: '本机 DSH',
      enabled: false,
      settings: { ...provider.settings, promptTimeoutMs: 60000 },
    },
    provider.revision,
  );
  const reopened = createConfigurationStore(directory);
  assert.deepEqual(reopened.getProvider(), changed);
  assert.equal(changed.createdAt, provider.createdAt);
  assert.equal(changed.revision, 2);
  assert.throws(
    () => reopened.updateProvider(providerInput(provider), provider.revision),
    /revision conflict/i,
  );
  assert.deepEqual(store.getProvider(), changed);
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
    const provider = store.getProvider();
    try {
      const saved = store.updateProvider({
        name, enabled: provider.enabled, settings: provider.settings
      }, 1);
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
    const winner = store.getProvider();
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

test('requires a still-registered member before committing a new production binding', (context) => {
  const { directory, store } = setup(context);
  const sessions = createSessionStore(directory);
  const member = store.createMember(memberInput);
  const binding = { ...storedBinding, key: { ...storedBinding.key, memberId: member.id } };
  store.deleteMember(member.id, member.revision);
  assert.throws(() => sessions.insert(binding), /no longer belongs/i);
  assert.equal(sessions.find(binding.key), undefined);
  const next = store.createMember(memberInput);
  const nextBinding = { ...binding, key: { ...binding.key, memberId: next.id } };
  const paused = store.updateMember(next.id, next.revision, () => ({
    ...memberInput,
    enabled: false,
  }));
  assert.throws(
    () => sessions.insert({ ...nextBinding, providerId: 'other' }),
    /no longer belongs/i,
  );
  sessions.insert(nextBinding);
  assert.deepEqual(store.bindings(next.id), [nextBinding]);
  assert.deepEqual(store.snapshot(next.id), { member: paused, provider: store.getProvider() });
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
  assert.throws(() => store.getProvider(), /Unsupported Teams database/);
  assert.throws(
    () => createSessionStore(directory).find(storedBinding.key),
    /Unsupported Teams database/,
  );
  assert.deepEqual(readFileSync(databasePath), original);
});

for (const version of [0, 1, 99]) {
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
        () => store.getProvider(),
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
      const provider = store.getProvider();
      {
        using database = new DatabaseSync(databasePath);
        mutate(database);
        assert.equal(database.prepare('PRAGMA user_version').get().user_version, 2);
      }
      const original = readFileSync(databasePath);
      const sessions = createSessionStore(directory);
      assert.throws(() => store.getProvider(), /Unsupported Teams database schema/);
      assert.throws(
        () =>
          store.updateProvider(
            { ...providerInput(provider), name: 'Should not save' },
            provider.revision,
          ),
        /Unsupported Teams database schema/,
      );
      assert.throws(() => store.createMember(memberInput), /Unsupported Teams database schema/);
      assert.throws(() => sessions.find(storedBinding.key), /Unsupported Teams database schema/);
      assert.throws(() => sessions.insert(storedBinding), /Unsupported Teams database schema/);
      assert.deepEqual(readFileSync(databasePath), original);
    },
  );
}

test('reads current schema without acquiring a write lock', (context) => {
  const { directory, store, databasePath } = setup(context);
  const provider = store.getProvider();
  const sessions = createSessionStore(directory);
  using writer = new DatabaseSync(databasePath);
  writer.exec('BEGIN IMMEDIATE');
  try {
    assert.deepEqual(store.getProvider(), provider);
    assert.equal(sessions.find(storedBinding.key), undefined);
  } finally {
    writer.exec('ROLLBACK');
  }
});
