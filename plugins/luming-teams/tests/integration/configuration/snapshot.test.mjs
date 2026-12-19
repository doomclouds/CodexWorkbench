import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { test } from 'node:test';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
import { memberInput } from '../../support/member.mjs';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-snapshot-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const reader = createTeamConfiguration(directory);
  const writer = createTeamConfiguration(directory);
  const initial = reader.provider.get();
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
    writer.provider.update(initial.revision, { enabled: false });
    writer.members.create(memberInput());
  });
  const candidates = reader.members.candidates();
  committed();
  assert.equal(writer.provider.get().enabled, false);
  assert.equal(writer.members.list().length, 1);
  assert.deepEqual(candidates, []);
});

test('unregistered bindings never include a binding of a newly registered member', (t) => {
  const { directory, reader, writer } = setup(t);
  assert.deepEqual(reader.members.unregistered(), []);
  const sessions = createSessionStore(directory, { requireMember: true });
  const committed = interleaveWrite(t, () => {
    const member = writer.members.create(memberInput());
    sessions.insert({
      key: { projectId: directory, memberId: member.id },
      providerId: member.providerId,
      sessionId: 'registered-session',
    });
  });
  const unregistered = reader.members.unregistered();
  committed();
  const member = writer.members.list()[0];
  assert.equal(writer.members.bindings(member.id).length, 1);
  assert.deepEqual(unregistered, []);
});

test('collection queries report malformed stored member data', (t) => {
  const { directory, reader, writer } = setup(t);
  const member = writer.members.create(memberInput());
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  database.prepare('UPDATE members SET avatar = ? WHERE id = ?').run('unknown', member.id);

  assert.throws(() => reader.members.candidates(), /avatar/);
  assert.throws(() => reader.members.unregistered(), /avatar/);
});
