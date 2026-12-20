import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { parseRequest } from '../../../src/contracts/task.ts';
import { initialTask } from '../../../src/core/tasks/lifecycle.ts';
import { createTaskService } from '../../../src/core/tasks/service.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';
import { memberInput } from '../../support/member.mjs';
import { request } from '../../support/task.mjs';

const projectId = 'my project';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-task-groups-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const configuration = createConfigurationStore(directory);
  const members = ['Alpha Engineer', 'Beta Engineer', 'Gamma Engineer'].map((name) =>
    configuration.createMember(memberInput(name)),
  );
  const store = createTaskStore(directory, projectId);
  return { directory, configuration, members, store };
}

function taskService(store, configuration, failedMemberId) {
  const runs = [];
  let next = 0;
  const service = createTaskService(
    projectId,
    store,
    {
      newId: () => 'task-' + String(++next).padStart(4, '0'),
      acquire: () => () => {},
      async run(memberId, _text, observer) {
        runs.push(memberId);
        const { member, provider } = configuration.snapshot(memberId);
        observer.start(member, provider);
        if (memberId === failedMemberId) {
          throw new Error('Synthetic connection failure');
        }

        observer.dispatch([]);
        observer.completed({ stopReason: 'end_turn', text: 'Synthetic delivery' });
      },
    },
    {},
  );

  return { service, runs };
}

function membership(directory) {
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  return database
    .prepare('SELECT id, group_id, group_title, group_order FROM tasks ORDER BY id')
    .all()
    .map((row) => ({ ...row }));
}

test('persists a named batch once and keeps replayed tasks in their original batches', async (t) => {
  const {
    directory,
    configuration,
    members: [alpha, beta, gamma],
    store,
  } = setup(t);
  const { service, runs } = taskService(store, configuration, beta.id);
  const a = request(alpha.id, 'first', { title: 'Inspect keyboard' });
  const b = request(beta.id, 'second', { title: 'Inspect layout' });
  const c = request(gamma.id, 'third', { title: 'Inspect 100% rendering' });
  const records = service.startGroup([a, b], 'Release verification');
  await service.drain();
  const ids = records.map(({ task }) => task.id);
  const firstGroup = service.groups({ limit: 51 })[0];
  assert.equal(firstGroup.id, ids[0]);
  assert.equal(firstGroup.title, 'Release verification');
  assert.deepEqual(
    firstGroup.tasks.map(({ id, status }) => [id, status]),
    [
      [ids[0], 'submitted'],
      [ids[1], 'failed'],
    ],
  );
  assert.ok(firstGroup.tasks[0].startedAt !== null && firstGroup.tasks[0].submittedAt !== null);
  assert.ok(firstGroup.tasks[1].startedAt !== null && firstGroup.tasks[1].finishedAt !== null);
  const original = membership(directory);

  const replay = service.startGroup([a, b], 'Retitled replay');
  assert.deepEqual(
    replay.map(({ task, created }) => [task.id, created]),
    ids.map((id) => [id, false]),
  );
  assert.deepEqual(membership(directory), original);
  assert.equal(service.groups({ limit: 51 }).length, 1);
  assert.equal(runs.length, 2);

  const partial = service.startGroup([b, c], 'Follow-up batch');
  await service.drain();
  const third = partial[1].task.id;
  assert.deepEqual(
    partial.map(({ created }) => created),
    [false, true],
  );
  assert.deepEqual(membership(directory), [
    ...original,
    { id: third, group_id: third, group_title: 'Follow-up batch', group_order: 1 },
  ]);
  assert.equal(runs.length, 3);
  const current = createTaskStore(directory, projectId).groups({ limit: 51 });
  assert.deepEqual(
    current.find(({ id }) => id === ids[0]),
    firstGroup,
  );
  assert.deepEqual(
    current.find(({ id }) => id === third).tasks.map(({ id }) => id),
    [third],
  );

  configuration.updateMember(alpha.id, alpha.revision, () =>
    memberInput('Renamed alpha', { avatar: 'panda' }),
  );
  assert.equal(
    service.groups({ limit: 51, query: 'ALPHA ENGINEER' })[0].tasks[0].avatar,
    alpha.avatar,
  );
  assert.equal(service.groups({ limit: 51, query: 'Renamed alpha' }).length, 0);
  assert.deepEqual(
    service.groups({ limit: 51, query: 'keyboard', status: 'failed' })[0].tasks.map(({ id }) => id),
    ids,
  );
  assert.deepEqual(
    service.groups({ limit: 51, query: '%' }).map(({ id }) => id),
    [third],
  );
  assert.deepEqual(
    service.groups({ limit: 51, query: 'Release verification' }).map(({ id }) => id),
    [ids[0]],
  );
  assert.deepEqual(
    service.groups({ limit: 51, status: 'failed' }).map(({ id }) => id),
    [ids[0]],
  );
});

function queued(project, member, id, title, createdAt) {
  return {
    ...initialTask(id, project, parseRequest(request(member.id, id, { title })), {}),
    createdAt,
    updatedAt: createdAt,
  };
}

test('paginates whole groups in a stable order, retains original child order, and isolates projects', (t) => {
  const {
    directory,
    configuration,
    members: [alpha, beta, gamma],
    store,
  } = setup(t);
  const first = queued(projectId, alpha, 'root-Z', 'First child', 100);
  const second = queued(projectId, beta, 'child-A', 'Second child', 100);
  const standalone = queued(projectId, gamma, 'standalone', 'Single report', 100);
  const older = queued(projectId, alpha, 'older', 'Old single report', 50);
  const foreign = queued('other project', alpha, 'other', 'Private title elsewhere', 200);
  store.createGroup([first, second], () => {}, true, 'Named batch');
  store.create(standalone, () => {});
  store.create(older, () => {});
  createTaskStore(directory, foreign.projectId).create(foreign, () => {});

  const one = store.groups({ limit: 1 });
  assert.deepEqual(
    one.map(({ id }) => id),
    [standalone.id],
  );
  const two = store.groups({ limit: 1, after: { id: one[0].id, createdAt: one[0].createdAt } });
  assert.deepEqual(
    two.map(({ id }) => id),
    [first.id],
  );
  assert.deepEqual(
    two[0].tasks.map(({ id }) => id),
    [first.id, second.id],
  );
  assert.deepEqual(
    store
      .groups({ limit: 1, after: { id: two[0].id, createdAt: two[0].createdAt } })
      .map(({ id }) => id),
    [older.id],
  );
  assert.deepEqual(
    store.groups({ limit: 1, after: { id: older.id, createdAt: older.createdAt } }),
    [],
  );
  assert.equal(store.groups({ limit: 51, query: 'Private title elsewhere' }).length, 0);
  assert.deepEqual(
    createTaskStore(directory, foreign.projectId)
      .groups({ limit: 51 })
      .map(({ id }) => id),
    [foreign.id],
  );

  configuration.updateMember(gamma.id, gamma.revision, () =>
    memberInput('Current name', { avatar: 'fox' }),
  );
  const fallback = store.groups({ limit: 51, query: 'Current name' });
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].id, standalone.id);
  assert.equal(fallback[0].tasks[0].memberName, 'Current name');
  assert.equal(fallback[0].tasks[0].avatar, 'fox');
  assert.equal(fallback[0].tasks[0].startedAt, null);
  assert.equal(fallback[0].tasks[0].submittedAt, null);
  assert.equal(fallback[0].tasks[0].finishedAt, null);
});

test('rolls back all new group rows when a later task fails permission or request validation', async (t) => {
  const {
    directory,
    configuration,
    members: [alpha, beta],
    store,
  } = setup(t);
  const { service, runs } = taskService(store, configuration);
  const a = request(alpha.id, 'independent');
  const b = request(beta.id, 'another');
  const first = service.start(a);
  await service.drain();
  const before = membership(directory);
  assert.deepEqual(before, [
    { id: first.id, group_id: null, group_title: null, group_order: null },
  ]);
  assert.throws(
    () =>
      service.startGroup(
        [
          b,
          { ...a, requestId: 'write-not-allowed', scope: { access: 'workspace-write', paths: [] } },
        ],
        'Denied',
      ),
    /Workspace write access denied/,
  );
  assert.throws(
    () => service.startGroup([b, { ...a, title: 'Conflicting replay' }], 'Conflict'),
    /request conflict/i,
  );
  assert.throws(() => service.startGroup([b], '   '), /group title/);
  assert.deepEqual(membership(directory), before);
  assert.equal(runs.length, 1);
  assert.throws(() => service.groups({ limit: 0 }), /query range/);
  assert.throws(() => service.groups({ limit: 52 }), /query range/);
});
