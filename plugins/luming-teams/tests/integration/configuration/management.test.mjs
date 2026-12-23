import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { bindProject } from '../../../src/storage/projects.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
import { memberInput } from '../../support/member.mjs';
import { request } from '../../support/task.mjs';

const providerId = 'deepseek-harness';
const entryPath = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-management-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const project = join(directory, '工作目录');
  mkdirSync(project);
  const { members, provider } = createTeamConfiguration(directory);
  const initial = provider.get(providerId);
  provider.update(providerId, initial.revision, { settings: { ...initial.settings, entryPath } });

  return { directory, project, members, provider, sessions: createTeamSessions({ directory }) };
}

test('DSH rejects the removed route without changing members or restricting unrelated ACP providers', async (t) => {
  const { members, provider, directory, sessions, project } = setup(t);
  const old = '[ "deepseek-account", "deepseek-flash" ]';
  const api = JSON.stringify(['deepseek-official', 'deepseek-flash']);
  assert.throws(() => members.create(memberInput('旧渠道', { modelId: old })), /channel disabled/);
  const member = members.create(memberInput('审查员', { modelId: api }));
  assert.throws(
    () => members.update(member.id, member.revision, { modelId: old }),
    /channel disabled/,
  );
  assert.deepEqual(members.get(member.id), member);
  {
    using db = new DatabaseSync(join(directory, 'bindings.sqlite'));
    db.prepare('UPDATE members SET model_id=? WHERE id=?').run(old, member.id);
  }
  assert.deepEqual(members.candidates(), []);
  assert.throws(() => members.copy(member.id, '旧成员副本'), /channel disabled/);
  const target = { project, memberId: member.id };
  await assert.rejects(sessions.inspect(target), /channel disabled/);
  const tasks = createTeamTasks({ project, directory });
  assert.throws(() => tasks.startSelected(request(member.id, 'retired')), /channel disabled/);
  assert.deepEqual(tasks.list(), []);
  assert.deepEqual(members.bindings(member.id), []);
  const disabled = members.update(member.id, member.revision, { enabled: false });
  assert.throws(
    () => members.update(member.id, disabled.revision, { enabled: true }),
    /channel disabled/,
  );
  const fixed = members.update(member.id, disabled.revision, { enabled: true, modelId: api });
  assert.equal(fixed.modelId, api);
  assert.equal(members.candidates()[0].id, member.id);
  const local = provider.create({
    kind: 'acp',
    name: 'Local ACP',
    enabled: true,
    settings: { ...provider.get(providerId).settings, entryPath: process.execPath, args: [] },
  });
  const external = members.create(
    memberInput('其他适配器', { providerId: local.id, modelId: old }),
  );
  assert.equal(external.modelId, old);
  assert.equal(members.candidates().length, 2);
});

test('management works offline and rejects stale edits and unsafe launcher values', (t) => {
  const { directory, members, provider } = setup(t);
  const another = createTeamConfiguration(directory);
  const initial = provider.get(providerId);
  assert.throws(
    () =>
      provider.update(providerId, initial.revision, {
        settings: { ...initial.settings, entryPath: 'relative.js' },
      }),
    /absolute provider/,
  );
  const offline = provider.update(providerId, initial.revision, {
    settings: { ...initial.settings, entryPath: join(directory, 'absent.js') },
  });
  assert.deepEqual(another.provider.get(providerId), offline);
  assert.throws(
    () => another.provider.update(providerId, initial.revision, { enabled: false }),
    /conflict/,
  );
  assert.deepEqual(members.list(), []);
  const original = members.create(memberInput());
  const copy = members.copy(original.id, '副本');
  assert.notEqual(original.id, copy.id);
  assert.equal(copy.instructions, original.instructions);
  assert.deepEqual(members.bindings(copy.id), []);
  const updated = another.members.update(copy.id, copy.revision, { sortOrder: 1, avatar: 'fox' });
  assert.throws(() => members.update(copy.id, copy.revision, { enabled: false }), /conflict/);
  assert.equal(members.list()[0].id, copy.id);
  assert.deepEqual(members.candidates()[0], {
    id: copy.id,
    name: '副本',
    avatar: 'fox',
    description: original.description,
  });
  assert.equal(provider.usage(providerId).length, 2);
  members.remove(copy.id, updated.revision);
  assert.deepEqual(another.members.list(), [original]);
});

test('a partial member edit reads the current record once and returns the committed row', (t) => {
  const { directory, members } = setup(t);
  const other = createTeamConfiguration(directory).members;
  const original = members.create(memberInput('Original', { reasoningEffort: 'high' }));
  const prepare = t.mock.method(DatabaseSync.prototype, 'prepare');
  const saved = members.update(original.id, original.revision, {
    name: '  Edited  ',
    sortOrder: -1,
    reasoningEffort: '',
  });
  const reads = prepare.mock.calls.filter(({ arguments: [sql] }) =>
    /^\s*SELECT\b.*\bFROM\s+members\b/isu.test(sql),
  );
  prepare.mock.restore();
  assert.equal(reads.length, 1);
  assert.deepEqual(saved, {
    ...original,
    name: 'Edited',
    sortOrder: -1,
    reasoningEffort: '',
    revision: original.revision + 1,
    updatedAt: saved.updatedAt,
  });
  assert.deepEqual(other.get(original.id), saved);
  members.create(memberInput('Taken'));
  assert.throws(() => members.update(saved.id, saved.revision, { name: 'Taken' }), /UNIQUE/);
  assert.throws(() => members.update(saved.id, saved.revision, { instructions: ' ' }));
  assert.throws(() => other.update(saved.id, original.revision, { name: 'Stale' }), /conflict/);
  assert.deepEqual(other.get(original.id), saved);
});

test('queued tasks reload the saved model and instructions, keeping the same session', async (t) => {
  const { directory, project, sessions, members } = setup(t);
  const original = members.create(memberInput());
  const target = { project, memberId: original.id };
  const first = sessions.prompt(target, '第一轮');
  const second = sessions.prompt(target, '第二轮');
  await setImmediate();
  const edited = createTeamConfiguration(directory).members.update(original.id, original.revision, {
    name: '审查官',
    instructions: '报告风险。',
    modelId: 'model-large',
    reasoningEffort: 'high',
  });
  const [before, after] = await Promise.all([first, second]);
  assert.match(before.reply.text, /前端工程师[\s\S]*遵守项目规范。/u);
  assert.match(after.reply.text, /审查官[\s\S]*报告风险。/u);
  assert.equal(before.options.find((option) => option.id === 'model').currentValue, 'model-small');
  assert.equal(after.options.find((option) => option.id === 'model').currentValue, 'model-large');
  assert.equal(
    after.options.find((option) => option.id === 'reasoning_effort').currentValue,
    'high',
  );
  assert.deepEqual(before.binding, after.binding);
  assert.deepEqual(members.bindings(original.id), [before.binding]);
  assert.throws(() => members.remove(original.id, edited.revision), /bindings/);
  assert.throws(
    () => members.update(original.id, edited.revision, { providerId: 'other' }),
    /bindings/,
  );
  const copy = members.copy(edited.id, '独立复核');
  assert.deepEqual(members.bindings(copy.id), []);
});

test('disabling while queued permits the active request but blocks its successor', async (t) => {
  const { project, members, sessions } = setup(t);
  const member = members.create(memberInput());
  const target = { project, memberId: member.id };
  const active = sessions.prompt(target, 'finish');
  const waiting = assert.rejects(sessions.prompt(target, 'blocked'), /disabled/);
  await setImmediate();
  members.update(member.id, member.revision, { enabled: false });
  const [completed] = await Promise.all([active, waiting]);
  assert.match(completed.reply.text, /finish$/u);
  assert.deepEqual(members.bindings(member.id), [completed.binding]);
});

test('disabling members or the provider hides candidates and blocks dispatch without losing bindings', async (t) => {
  const { project, members, sessions, provider } = setup(t);
  const member = members.create(memberInput());
  const target = { project, memberId: member.id };
  const first = await sessions.inspect(target);
  const disabled = members.update(member.id, member.revision, { enabled: false });
  assert.deepEqual(members.candidates(), []);
  await assert.rejects(sessions.prompt(target, 'blocked'), /disabled/);
  members.update(member.id, disabled.revision, { enabled: true });
  const stopped = provider.update(providerId, provider.get(providerId).revision, {
    enabled: false,
  });
  assert.deepEqual(members.candidates(), []);
  await assert.rejects(sessions.inspect(target), /disabled/);
  provider.update(providerId, stopped.revision, { enabled: true });
  assert.equal(members.candidates().length, 1);
  assert.deepEqual((await sessions.inspect(target)).binding, first.binding);
});

test('unknown members cannot create or dispatch sessions', async (t) => {
  const { project, directory, members, sessions } = setup(t);
  const target = { project, memberId: 'unknown-member' };
  await assert.rejects(sessions.inspect(target), /Unknown member/);
  await assert.rejects(sessions.prompt(target, 'blocked'), /Unknown member/);
  assert.deepEqual(members.list(), []);
  assert.equal(
    createSessionStore(directory).find({
      projectId: bindProject(project).id,
      memberId: target.memberId,
    }),
    undefined,
  );
});

test('connection check and model discovery do not create members or bindings', async (t) => {
  const { directory, members, provider } = setup(t);
  assert.equal((await provider.testConnection(providerId)).protocolVersion, 1);
  const options = await provider.discoverOptions(providerId, 'model-large');
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-large');
  assert.deepEqual(members.list(), []);
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  assert.equal(database.prepare('SELECT count(*) AS count FROM session_bindings').get().count, 0);
});

test('provider operations require an explicit identity to select the launcher and model', async (t) => {
  const { directory, provider } = setup(t);
  const preset = provider.get(providerId);
  const second = provider.create({
    kind: 'deepseek-harness',
    name: 'Second DSH',
    enabled: true,
    settings: preset.settings,
  });

  assert.throws(() => provider.get());
  assert.throws(() => provider.usage());
  assert.throws(() => provider.references());
  assert.throws(() => provider.update(preset.revision, { enabled: false }));
  assert.deepEqual(provider.get(providerId), preset);
  await assert.rejects(provider.testConnection());
  await assert.rejects(provider.discoverOptions());

  provider.update(providerId, preset.revision, {
    settings: { ...preset.settings, entryPath: join(directory, 'absent.js') },
  });
  await assert.rejects(provider.testConnection(providerId), /entry path/);
  assert.equal((await provider.testConnection(second.id)).protocolVersion, 1);
  const options = await provider.discoverOptions(second.id, 'model-large');
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-large');
});
