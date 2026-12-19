import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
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
const legacy = {
  key: { projectId: 'legacy/project', memberId: 'legacy-member' },
  providerId,
  sessionId: 'legacy-session',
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

function legacyDatabase(path) {
  using database = new DatabaseSync(path);
  database.exec(`
    CREATE TABLE session_bindings (
      project_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      PRIMARY KEY (project_id, member_id),
      UNIQUE (provider_id, session_id)
    ) STRICT
  `);
  database
    .prepare('INSERT INTO session_bindings VALUES (?, ?, ?, ?)')
    .run(legacy.key.projectId, legacy.key.memberId, legacy.providerId, legacy.sessionId);
}

test('initializes only the built-in provider, and retains edits across instances', (context) => {
  const { directory, store } = setup(context);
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

test('migrates legacy bindings without allocating new member IDs or inventing configuration', (context) => {
  const { directory, store, databasePath } = setup(context);
  legacyDatabase(databasePath);
  assert.deepEqual(store.listMembers(), []);
  assert.deepEqual(store.bindings(), [legacy]);
  assert.deepEqual(store.bindings(legacy.key.memberId), [legacy]);
  assert.throws(() => store.getMember(legacy.key.memberId), /Unknown member/);
  assert.throws(
    () => store.adoptMember('missing-id', memberInput),
    /no existing session bindings/i,
  );
  assert.throws(
    () => store.adoptMember(legacy.key.memberId, { ...memberInput, providerId: 'other' }),
    /provider differs/i,
  );
  const adopted = store.adoptMember(legacy.key.memberId, memberInput);
  assert.equal(adopted.id, legacy.key.memberId);
  assert.equal(adopted.revision, 1);
  assert.deepEqual(store.snapshot(adopted.id), { member: adopted, provider: store.getProvider() });
  assert.deepEqual(createSessionStore(directory).find(legacy.key), legacy);
  assert.deepEqual(createConfigurationStore(directory).bindings(adopted.id), [legacy]);
  assert.throws(() => store.adoptMember(adopted.id, memberInput), /UNIQUE/);
});

test('requires a still-registered member before committing a new production binding', (context) => {
  const { directory, store } = setup(context);
  const sessions = createSessionStore(directory, { requireMember: true });
  const member = store.createMember(memberInput);
  const binding = { ...legacy, key: { ...legacy.key, memberId: member.id } };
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
  assert.throws(() => store.deleteMember(next.id, paused.revision), /existing session bindings/i);
  assert.throws(
    () =>
      store.updateMember(next.id, paused.revision, () => ({ ...memberInput, providerId: 'other' })),
    /existing session bindings/i,
  );
  assert.deepEqual(sessions.find(nextBinding.key), nextBinding);
  assert.deepEqual(store.getMember(next.id), paused);
});

test('rejects unknown database schema versions without applying migrations', (context) => {
  const { directory, store, databasePath } = setup(context);
  {
    using database = new DatabaseSync(databasePath);
    database.exec('PRAGMA user_version = 99');
  }
  assert.throws(() => store.getProvider(), /Unsupported Teams database schema version: 99/);
  assert.throws(
    () => createSessionStore(directory).find(legacy.key),
    /Unsupported Teams database schema version: 99/,
  );
  using database = new DatabaseSync(databasePath);
  assert.equal(database.prepare('PRAGMA user_version').get().user_version, 99);
  assert.equal(
    database.prepare('SELECT count(*) AS count FROM sqlite_schema WHERE type = ?').get('table')
      .count,
    0,
  );
});
