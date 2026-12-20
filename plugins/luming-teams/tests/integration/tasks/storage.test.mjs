import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { parseRequest } from '../../../src/contracts/task.ts';
import { initialTask, phaseChange, transition } from '../../../src/core/tasks/lifecycle.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';
import { memberInput } from '../../support/member.mjs';

const projectId = 'project';
const origin = { threadId: 'thread', coordinatorModel: 'coordinator' };

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-task-storage-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const configuration = createConfigurationStore(directory);

  return { directory, configuration, store: createTaskStore(directory, projectId) };
}

function request(memberId, requestId = 'request') {
  return parseRequest({
    requestId,
    memberId,
    title: 'Task',
    objective: 'Inspect',
    instructions: 'Check the source.',
    scope: { access: 'read-only', paths: ['src'] },
    acceptanceCriteria: [{ id: 'c1', description: 'Evidence available' }],
    references: [{ kind: 'file', path: 'src/index.ts', line: 1 }],
  });
}

function nextState(store, id, status, phase) {
  return store.change(id, (task) => transition(task, status, phase, status));
}

function submit(store, id) {
  nextState(store, id, 'running', 'preparing');

  return store.change(id, (current) => {
    const change = transition(current, 'submitted', 'awaiting_review', 'submitted');
    const submittedAt = change.state.updatedAt;
    change.state.submittedAt = submittedAt;
    change.delivery = {
      content: 'Delivered',
      summary: null,
      artifacts: [],
      evidence: [],
      limitations: [],
      submittedAt,
    };

    return change;
  });
}

function taskReads(t, run) {
  const prepare = t.mock.method(DatabaseSync.prototype, 'prepare');
  try {
    const task = run();
    const queries = prepare.mock.calls.filter(({ arguments: [sql] }) =>
      /^\s*SELECT\b[\s\S]*\bFROM\s+(?:tasks|task_deliveries|task_reviews)\b/iu.test(sql),
    );

    return { task, reads: queries.length };
  } finally {
    prepare.mock.restore();
  }
}

test('reads a full task once and returns the actual persisted state after a progress change', (t) => {
  const { store, configuration } = setup(t);
  const member = configuration.createMember(memberInput());
  const initial = initialTask('task', projectId, request(member.id), origin);
  store.create(initial, () => {});
  const first = taskReads(t, () => store.get(initial.id));
  assert.equal(first.reads, 1);
  assert.deepEqual(first.task, initial);

  const changed = taskReads(t, () =>
    store.change(initial.id, (task) => {
      const change = phaseChange(task, 'waiting_member', 'updated');
      task.request.title = 'unsaved';

      return change;
    }),
  );
  assert.equal(changed.reads, 1);
  assert.equal(changed.task.request.title, initial.request.title);
  assert.deepEqual(changed.task, store.get(initial.id));
  assert.equal(changed.task.revision, 2);
  assert.equal(store.events(initial.id, 1)[0].message, 'updated');
});

test('keeps the selected task identity and revision while applying changes', (t) => {
  const { directory, store, configuration } = setup(t);
  const member = configuration.createMember(memberInput());
  const input = request(member.id);
  const initial = initialTask('task', projectId, input, origin);
  const foreign = initialTask('foreign-task', 'foreign-project', input, origin);
  const outside = createTaskStore(directory, foreign.projectId);
  store.create(initial, () => {});
  outside.create(foreign, () => {});

  const changed = store.change(initial.id, (task) => {
    const change = phaseChange(task, 'waiting_member', 'updated');
    task.id = foreign.id;
    task.projectId = foreign.projectId;

    return change;
  });
  assert.equal(changed.id, initial.id);
  assert.deepEqual(changed, store.get(initial.id));
  assert.equal(changed.revision, 2);
  assert.deepEqual(outside.get(foreign.id), foreign);
  assert.equal(outside.events(foreign.id, 0).length, 1);

  assert.throws(
    () =>
      store.change(initial.id, (task) => {
        task.revision = 10;

        return phaseChange(task, 'waiting_member', 'invalid revision');
      }),
    /revision/i,
  );
  assert.deepEqual(store.get(initial.id), changed);
  assert.equal(store.events(initial.id, 0).length, changed.revision);
  assert.deepEqual(
    store.change(initial.id, (task) => {
      task.id = foreign.id;
      task.request.title = 'unsaved';

      return null;
    }),
    changed,
  );
});

test('reports malformed stored delivery data and rolls back malformed changes', (t) => {
  const { store, configuration, directory } = setup(t);
  const member = configuration.createMember(memberInput());
  const initial = initialTask('task', projectId, request(member.id), origin);
  store.create(initial, () => {});
  assert.throws(
    () =>
      store.change(initial.id, (task) => {
        const change = phaseChange(task, 'waiting_member', 'invalid');
        change.state.snapshot = {};

        return change;
      }),
    /memberName/,
  );
  assert.deepEqual(store.get(initial.id), initial);
  assert.equal(store.events(initial.id, 0).length, 1);

  const submitted = submit(store, initial.id);
  assert.throws(
    () =>
      store.change(initial.id, (task) => {
        const change = transition(task, 'accepted', 'finished', 'invalid review');
        change.review = {
          expectedRevision: task.revision,
          decision: 'accept',
          reviewerKind: 'codex',
          reviewerModel: 'coordinator',
          summary: 'Reviewed',
          checks: [{ criterionId: 'c1', result: 'passed', reason: 'Confirmed' }],
          evidence: {},
          reviewedAt: change.state.updatedAt,
        };

        return change;
      }),
    /evidence/,
  );
  assert.deepEqual(store.get(initial.id), submitted);
  assert.equal(store.events(initial.id, 0).length, submitted.revision);
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  database
    .prepare('UPDATE task_deliveries SET artifacts_json = ? WHERE task_id = ?')
    .run('{}', initial.id);
  assert.throws(() => store.get(initial.id), /artifacts/);
});

test('a fresh database creates all seven tables in one transaction', (t) => {
  const { configuration, directory } = setup(t);
  assert.deepEqual(configuration.listMembers(), []);
  using database = new DatabaseSync(join(directory, 'bindings.sqlite'));
  const tables = database
    .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
    .all();
  assert.deepEqual(
    tables.map((row) => row.name),
    [
      'members',
      'providers',
      'session_bindings',
      'task_deliveries',
      'task_events',
      'task_reviews',
      'tasks',
    ],
  );
});

test('persists idempotent creation and prevents cross-project reads and mutation', (t) => {
  const { directory, configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const input = request(member.id);
  const initial = initialTask('task-1', projectId, input, origin);
  const result = store.create(initial, (parent) => assert.equal(parent, undefined));
  assert.equal(result.created, true);
  assert.deepEqual(result.task, initial);
  const reopened = createTaskStore(directory, projectId);
  const duplicate = reopened.create(initialTask('other-id', projectId, input, {}), () =>
    assert.fail('duplicate parent check'),
  );
  assert.deepEqual(duplicate, {
    task: initial,
    created: false,
    memberName: member.name,
    memberAvatar: member.avatar,
  });
  assert.throws(
    () =>
      reopened.create(
        initialTask('other-id', projectId, { ...input, title: 'Conflict' }, origin),
        () => {},
      ),
    /request conflict/i,
  );
  assert.throws(() => configuration.deleteMember(member.id, member.revision), /existing tasks/i);
  assert.throws(
    () =>
      store.create(initialTask('task-2', projectId, request('absent', 'other'), origin), () => {}),
    /Unknown member/i,
  );

  const outside = createTaskStore(directory, 'outside');
  assert.throws(() => outside.get(initial.id), /Unknown task/i);
  assert.throws(() => outside.progress(initial.id), /Unknown task/i);
  assert.throws(() => outside.events(initial.id, 0), /Unknown task/i);
  assert.throws(
    () => outside.change(initial.id, () => assert.fail('foreign mutation')),
    /Unknown task/i,
  );
  assert.throws(() => outside.create(initial, () => {}), /project/i);
  const foreignRequest = { ...input, previousTaskId: initial.id, relation: 'rework' };
  assert.throws(
    () =>
      outside.create(initialTask('foreign', 'outside', foreignRequest, {}), (parent) => {
        assert.equal(parent, undefined);
        throw new Error('Parent missing');
      }),
    /Parent missing/i,
  );
  assert.equal(outside.create(initialTask('local', 'outside', input, {}), () => {}).created, true);
  assert.deepEqual(
    reopened.list({ limit: 10, offset: 0 }).map((task) => task.id),
    [initial.id],
  );
  assert.deepEqual(outside.active(), ['local']);
  assert.deepEqual(reopened.active(), [initial.id]);
  assert.equal(reopened.events(initial.id, 0).length, 1);
});

test('loads immutable deliveries and reviews, with transaction rollback and ordered events', (t) => {
  const { directory, configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const initial = initialTask('task', projectId, request(member.id), origin);
  store.create(initial, () => {});
  const submitted = submit(store, initial.id);
  assert.equal(submitted.delivery.content, 'Delivered');
  assert.throws(
    () =>
      store.change(initial.id, (current) => ({
        ...transition(current, 'accepted', 'finished', 'accepted'),
        delivery: submitted.delivery,
      })),
    /UNIQUE/i,
  );
  assert.deepEqual(store.get(initial.id), submitted);
  assert.deepEqual(
    store.change(initial.id, () => null),
    submitted,
  );
  const accepted = store.change(initial.id, (current) => {
    const change = transition(current, 'accepted', 'finished', 'accepted');
    change.state.reviewedAt = change.state.updatedAt;
    change.review = {
      expectedRevision: current.revision,
      decision: 'accept',
      reviewerKind: 'codex',
      reviewerModel: 'coordinator',
      summary: 'Reviewed',
      checks: [{ criterionId: 'c1', result: 'passed', reason: 'Confirmed' }],
      evidence: [{ kind: 'inspection', description: 'Verified' }],
      reviewedAt: change.state.updatedAt,
    };

    return change;
  });
  const reopened = createTaskStore(directory, projectId);
  const reread = taskReads(t, () => reopened.get(initial.id));
  assert.equal(reread.reads, 1);
  assert.deepEqual(reread.task, accepted);
  assert.deepEqual(accepted.delivery, submitted.delivery);
  assert.equal(accepted.review.decision, 'accept');
  assert.deepEqual(reopened.active(), []);
  assert.equal(reopened.progress(initial.id).status, 'accepted');
  assert.deepEqual(
    reopened.events(initial.id, 1).map((event) => event.sequence),
    [2, 3, 4],
  );
  assert.deepEqual(
    reopened.events(initial.id, 3).map((event) => event.kind),
    ['accepted'],
  );
  assert.deepEqual(reopened.list({ status: 'queued', limit: 10, offset: 0 }), []);
  assert.equal(
    reopened.list({ memberId: member.id, status: 'accepted', limit: 1, offset: 0 })[0].id,
    initial.id,
  );
  assert.deepEqual(reopened.list({ limit: 1, offset: 1 }), []);
});

test('limits event pages without changing sequence and rejects malformed revision in the same transaction', (t) => {
  const { store, configuration } = setup(t);
  const member = configuration.createMember(memberInput());
  const id = 'task';
  store.create(initialTask(id, projectId, request(member.id), origin), () => {});
  for (let index = 0; index < 101; index += 1) {
    store.change(id, (task) => phaseChange(task, 'waiting_member', String(index)));
  }
  assert.equal(store.events(id, 0).length, 100);
  assert.deepEqual(
    store.events(id, 100).map((event) => event.sequence),
    [101, 102],
  );
  assert.deepEqual(
    store.recentEvents(id, 3).map((event) => event.sequence),
    [100, 101, 102],
  );
  store.change(id, (task) => ({
    ...phaseChange(task, 'waiting_member', 'active'),
    kind: 'heartbeat',
  }));
  assert.equal(store.events(id, 102)[0].kind, 'heartbeat');
  assert.deepEqual(
    store.recentEvents(id, 3).map((event) => event.sequence),
    [100, 101, 102],
  );
  const current = store.get(id);
  assert.throws(
    () =>
      store.change(id, (task) => ({
        kind: 'invalid',
        state: { ...phaseChange(task, 'waiting_member', 'invalid').state, revision: 0 },
      })),
    /revision/i,
  );
  assert.deepEqual(store.get(id), current);
});

test(
  'two independent processes submit the same request once and serialize subsequent changes',
  { timeout: 15000 },
  async (t) => {
    const { directory, configuration, store } = setup(t);
    const member = configuration.createMember(memberInput());
    const input = request(member.id);
    const taskStoreUrl = new URL('../../../src/storage/tasks/store.ts', import.meta.url).href;
    const lifecycleUrl = new URL('../../../src/core/tasks/lifecycle.ts', import.meta.url).href;
    const script = `
    import { createTaskStore } from ${JSON.stringify(taskStoreUrl)};
    import { initialTask, phaseChange } from ${JSON.stringify(lifecycleUrl)};
    const [directory, id, input] = process.argv.slice(1);
    const store = createTaskStore(directory, 'project');
    const result = store.create(initialTask(id, 'project', JSON.parse(input), {}), () => {});
    const changed = store.change(result.task.id, task => phaseChange(task, 'waiting_member', id));
    process.stdout.write(JSON.stringify({ id: result.task.id, created: result.created, revision: changed.revision }));
  `;
    const run = promisify(execFile);
    const outputs = await Promise.all(
      ['first', 'second'].map(async (id) => {
        const { stdout } = await run(
          process.execPath,
          ['--input-type=module', '-e', script, directory, id, JSON.stringify(input)],
          { timeout: 10000 },
        );

        return JSON.parse(stdout);
      }),
    );
    assert.equal(outputs.filter((output) => output.created).length, 1);
    assert.equal(outputs[0].id, outputs[1].id);
    assert.equal(store.list({ limit: 10, offset: 0 }).length, 1);
    assert.deepEqual(new Set(outputs.map((output) => output.revision)), new Set([2, 3]));
    const events = store.events(outputs[0].id, 0);
    assert.deepEqual(
      events.map((event) => event.sequence),
      [1, 2, 3],
    );
    assert.deepEqual(
      new Set(events.slice(1).map((event) => event.message)),
      new Set(['first', 'second']),
    );
  },
);
