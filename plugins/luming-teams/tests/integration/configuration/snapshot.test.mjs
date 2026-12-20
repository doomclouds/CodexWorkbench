import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { test } from 'node:test';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { parseRequest } from '../../../src/contracts/task.ts';
import { initialTask } from '../../../src/core/tasks/lifecycle.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';
import { memberInput } from '../../support/member.mjs';

const providerId = 'deepseek-harness';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-snapshot-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reader = createTeamConfiguration(directory);
  const writer = createTeamConfiguration(directory);
  const initial = reader.provider.get(providerId);
  {
    using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
    database.exec('PRAGMA journal_mode = WAL');
  }

  return { directory, reader, writer, initial };
}

function interleaveWrite(t, write) {
  let written = false;

  function intercept(read) {
    return function (...args) {
      const result = read.apply(this, args);
      const config = this.columns().some((column) =>
        ['providers', 'members', 'session_bindings'].includes(column.table),
      );

      if (config && !written) {
        written = true;
        write();
      }

      return result;
    };
  }

  for (const method of ['get', 'all']) {
    t.mock.method(StatementSync.prototype, method, intercept(StatementSync.prototype[method]));
  }

  return () => assert.equal(written, true, 'The competing write must occur during collection');
}

test('candidates never combine an enabled provider with members created after it was disabled', (t) => {
  const { reader, writer, initial } = setup(t);
  assert.deepEqual(reader.members.candidates(), []);
  const committed = interleaveWrite(t, () => {
    writer.provider.update(providerId, initial.revision, { enabled: false });
    writer.members.create(memberInput());
  });
  const candidates = reader.members.candidates();
  committed();
  assert.equal(writer.provider.get(providerId).enabled, false);
  assert.equal(writer.members.list().length, 1);
  assert.deepEqual(candidates, []);
});

test('collection queries report malformed stored member data', (t) => {
  const { directory, reader, writer } = setup(t);
  const member = writer.members.create(memberInput());
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  database.prepare('UPDATE members SET avatar = ? WHERE id = ?').run('unknown', member.id);

  assert.throws(() => reader.members.candidates(), /avatar/);
  assert.throws(() => reader.members.catalog(), /avatar/);
});

test('reads one multi-provider snapshot and filters each member by its own provider status', (t) => {
  const { directory, reader, writer, initial } = setup(t);
  const acp = writer.provider.create({
    name: 'Another ACP',
    enabled: true,
    kind: 'acp',
    settings: {
      entryPath: join(directory, 'agent.exe'),
      args: ['--acp'],
      controlTimeoutMs: 1000,
      promptTimeoutMs: 2000,
    },
  });
  const dshMember = writer.members.create(memberInput('DSH'));
  const acpMember = writer.members.create(memberInput('ACP', { providerId: acp.id }));
  const ids = () =>
    reader.members
      .candidates()
      .map((member) => member.id)
      .sort();
  assert.deepEqual(ids(), [dshMember.id, acpMember.id].sort());
  const committed = interleaveWrite(t, () => {
    writer.provider.update(providerId, initial.revision, { enabled: false });
    writer.members.create(memberInput('Later'));
  });
  assert.deepEqual(ids(), [dshMember.id, acpMember.id].sort());
  committed();
  assert.deepEqual(ids(), [acpMember.id]);
  assert.deepEqual(
    reader.provider.usage(acp.id).map((member) => member.id),
    [acpMember.id],
  );
});

test('collects members, providers, and their references from one consistent catalog snapshot', (t) => {
  const { directory, reader, writer, initial } = setup(t);
  const member = writer.members.create(memberInput());
  const first = reader.members.catalog();
  assert.deepEqual(first, {
    members: [{ ...member, references: { bindings: 0, tasks: 0 } }],
    providers: [{ ...initial, references: { members: 1, bindings: 0, tasks: 0 } }],
  });
  const sessions = createSessionStore(directory);
  const binding = {
    key: { projectId: 'project', memberId: member.id },
    providerId: initial.id,
    sessionId: 'session',
    permissionMode: 'read-only',
  };
  const committed = interleaveWrite(t, () => {
    writer.provider.update(providerId, initial.revision, { enabled: false });
    writer.members.create(memberInput('New role'));
    sessions.insert(binding, {
      kind: initial.kind,
      entryPath: initial.settings.entryPath,
      permissionMode: 'read-only',
    });
  });
  assert.deepEqual(reader.members.catalog(), first);
  committed();

  const next = reader.members.catalog();
  assert.equal(next.members.length, 2);
  assert.deepEqual(next.members.find(({ id }) => id === member.id).references, {
    bindings: 1,
    tasks: 0,
  });
  assert.deepEqual(reader.members.bindings(member.id), [binding]);
  assert.equal(next.providers[0].enabled, false);
  assert.deepEqual(next.providers[0].references, { members: 2, bindings: 1, tasks: 0 });
});

test('model name caching merges discoveries and rejects late results from an old provider revision', (t) => {
  const { directory, reader, writer, initial } = setup(t);
  const first = writer.members.create(memberInput('First', { modelId: 'first' }));
  const second = writer.members.create(memberInput('Second', { modelId: 'second' }));
  const other = createConfigurationStore(directory);
  const configuration = createConfigurationStore(directory);
  let at = 0;
  const options = (value, name) => ({
    at: ++at,
    status: 'ready',
    discovery: true,
    options: [{ id: 'model', currentValue: value, choices: [{ value, name }] }],
  });
  configuration.recordProbe(initial, options('first', 'First name'));
  other.recordProbe(initial, options('second', 'Second name'));
  assert.equal(reader.members.catalog().members[0].modelName, undefined);
  const named = reader.members.catalog({}).members;
  assert.equal(named.find(({ id }) => id === first.id).modelName, 'First name');
  assert.equal(named.find(({ id }) => id === second.id).modelName, 'Second name');

  const updated = writer.provider.update(providerId, initial.revision, { name: 'New version' });
  configuration.recordProbe(initial, options('first', 'Late old name'));
  assert.equal(
    reader.members.catalog({}).members.find(({ id }) => id === first.id).modelName,
    undefined,
  );
  configuration.recordProbe(updated, options('first', 'New name'));
  other.recordProbe(initial, options('first', 'Late old name'));
  const refreshed = reader.members.catalog({}).members;
  assert.equal(refreshed.find(({ id }) => id === first.id).modelName, 'New name');
  assert.equal(refreshed.find(({ id }) => id === second.id).modelName, undefined);
});

test('provider service validates launch configuration and retains distinct DSH instance IDs', (t) => {
  const { reader, writer, initial } = setup(t);
  const { settings } = initial;
  const draft = { name: 'Second DSH', enabled: true, kind: initial.kind, settings };
  const second = writer.provider.create(draft);
  assert.notEqual(second.id, initial.id);
  assert.equal(second.kind, initial.kind);
  assert.throws(
    () =>
      writer.provider.create({
        ...draft,
        kind: 'acp',
        name: 'Relative path',
        settings: { ...settings, entryPath: 'relative/agent.exe' },
      }),
    /absolute provider entry path/,
  );
  assert.throws(() => writer.provider.update(second.id, second.revision, { kind: 'acp' }), /kind/);
  const member = writer.members.create(memberInput('Second role', { providerId: second.id }));
  assert.deepEqual(reader.provider.references(second.id), { members: 1, bindings: 0, tasks: 0 });
  assert.deepEqual(reader.provider.references(initial.id), { members: 0, bindings: 0, tasks: 0 });
  writer.provider.remove(initial.id, initial.revision);
  assert.deepEqual(reader.provider.list(), [second]);
  assert.deepEqual(
    reader.members.candidates().map(({ id }) => id),
    [member.id],
  );
});

test('reads the complete directory in two data queries, including queued-task references', (t) => {
  const { directory, reader, writer, initial } = setup(t);
  const second = writer.provider.create({
    kind: 'deepseek-harness',
    name: 'Second DSH',
    enabled: true,
    settings: initial.settings,
  });
  const members = Array.from({ length: 12 }, (_, index) =>
    writer.members.create(
      memberInput('Role ' + index, {
        providerId: index < 6 ? initial.id : second.id,
        sortOrder: index,
      }),
    ),
  );
  const sessions = createSessionStore(directory);
  for (const member of [members[0], members[6]]) {
    sessions.insert(
      {
        key: { projectId: 'project', memberId: member.id },
        providerId: member.providerId,
        sessionId: 'session-' + member.id,
        permissionMode: 'read-only',
      },
      { kind: initial.kind, entryPath: initial.settings.entryPath, permissionMode: 'read-only' },
    );
  }
  const queued = initialTask(
    'queued-task',
    'project',
    parseRequest({
      requestId: 'queue',
      memberId: members[6].id,
      title: 'Inspect',
      objective: 'Read',
      instructions: 'Review',
      scope: { access: 'read-only', paths: [] },
      acceptanceCriteria: [{ id: 'one', description: 'Verify' }],
    }),
    {},
  );
  createTaskStore(directory, 'project').create(queued, () => {});
  const config = createConfigurationStore(directory);
  const expected = {
    members: config.listMembers().map((member) => ({
      ...member,
      references: config.memberReferences(member.id),
    })),
    providers: config.listProviders().map((provider) => ({
      ...provider,
      references: config.providerReferences(provider.id),
    })),
  };

  const prepare = t.mock.method(DatabaseSync.prototype, 'prepare');
  const catalog = reader.members.catalog();
  const reads = prepare.mock.calls.filter(
    ({ arguments: [sql] }) => /^\s*SELECT\b/iu.test(sql) && !/\bsqlite_schema\b/u.test(sql),
  );
  prepare.mock.restore();
  assert.deepEqual(catalog, expected);
  assert.deepEqual(catalog.providers.find(({ id }) => id === second.id).references, {
    members: 6,
    bindings: 1,
    tasks: 1,
  });
  assert.equal(reads.length, 2);
});
