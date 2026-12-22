import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { parseRequest } from '../../../src/contracts/task.ts';
import { taskChannel } from '../../../src/core/tasks/communication.ts';
import {
  initialTask,
  phaseChange,
  requestCancellation,
  transition,
} from '../../../src/core/tasks/lifecycle.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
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
  return submitRunning(store, id);
}

function submitRunning(store, id) {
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

test('a fresh database creates all eight tables in one transaction', (t) => {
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
      'task_messages',
      'task_reviews',
      'tasks',
    ],
  );
});

test('upgrades a v4 database once across processes without changing existing records', async (t) => {
  const { configuration, directory, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const binding = {
    key: { projectId, memberId: member.id },
    providerId: member.providerId,
    sessionId: 'session',
    permissionMode: 'read-only',
  };
  const sessions = createSessionStore(directory);
  sessions.insert(binding, {
    kind: 'deepseek-harness',
    entryPath: null,
    permissionMode: 'read-only',
  });
  const initial = initialTask('task', projectId, request(member.id), origin);
  store.create(initial, () => {});
  submit(store, initial.id);
  store.change(initial.id, (task) => {
    const change = transition(task, 'accepted', 'finished', 'accepted');
    change.review = {
      expectedRevision: task.revision,
      decision: 'accept',
      reviewerKind: 'codex',
      reviewerModel: null,
      summary: 'Reviewed',
      checks: [{ criterionId: 'c1', result: 'passed', reason: 'Confirmed' }],
      evidence: [{ kind: 'inspection', description: 'Verified' }],
      reviewedAt: change.state.updatedAt,
    };

    return change;
  });

  const databasePath = join(directory, 'bindings.sqlite');
  const tables = [
    'members',
    'providers',
    'tasks',
    'session_bindings',
    'task_events',
    'task_reviews',
    'task_deliveries',
  ];
  function allRecords(database) {
    return tables.map((table) =>
      database.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all(),
    );
  }
  let original;
  {
    using database = new DatabaseSync(databasePath);
    database.exec('DROP TABLE task_messages; PRAGMA user_version = 4;');
    original = allRecords(database);
  }
  const taskStoreUrl = new URL('../../../src/storage/tasks/store.ts', import.meta.url).href;
  const script = `
    import { createTaskStore } from ${JSON.stringify(taskStoreUrl)};
    const store = createTaskStore(process.argv[1], 'project');
    process.stdout.write(String(store.get('task').revision));
  `;
  const run = promisify(execFile);
  const outputs = await Promise.all(
    Array.from({ length: 2 }, () =>
      run(process.execPath, ['--input-type=module', '-e', script, directory], { timeout: 10000 }),
    ),
  );
  assert.deepEqual(
    outputs.map(({ stdout }) => stdout),
    ['4', '4'],
  );
  using database = new DatabaseSync(databasePath);
  assert.equal(database.prepare('PRAGMA user_version').get().user_version, 5);
  assert.deepEqual(allRecords(database), original);
  assert.deepEqual(database.prepare('SELECT * FROM task_messages').all(), []);
  assert.deepEqual(sessions.find(binding.key), binding);
  assert.deepEqual(store.messages(initial.id, 0, 100), []);
});

function startMessaging(store, member, id = 'task', communication = true) {
  store.create(initialTask(id, projectId, request(member.id, id), origin), () => {});
  return store.change(id, (task) => {
    const change = transition(task, 'running', 'working', 'Current tool progress');
    change.state.snapshot = {
      communication,
      memberName: member.name,
      memberAvatar: member.avatar,
      memberRevision: member.revision,
      memberInstructions: member.instructions,
      providerName: 'Provider',
      providerRevision: 1,
      modelId: member.modelId,
      reasoningEffort: null,
      actualModelId: null,
      actualModelName: null,
      actualReasoningEffort: null,
    };
    change.state.dispatchStartedAt = change.state.updatedAt;

    return change;
  });
}

function messageInput(requestId, kind, fields = {}) {
  return { requestId, kind, text: requestId, ...fields };
}

test('a retried answered question stays resolved without claiming the answer again', async (t) => {
  const { configuration, store } = setup(t);
  const task = startMessaging(store, configuration.createMember(memberInput()));
  const { channel } = taskChannel(store, task.id, new AbortController().signal, () => 'test-plan');
  channel.setAvailable(true);
  const message = messageInput('same-question', 'question');
  const first = await channel.exchange({ message });
  assert.equal(first.pending, true);
  const answer = store.sendMessage(
    task.id,
    'leader',
    messageInput('clarification', 'answer', { replyTo: first.recorded }),
  );
  const delivered = await channel.exchange({});
  assert.equal(delivered.messages[0].sequence, answer.sequence);
  const retry = await channel.exchange({ message, acknowledge: [answer.sequence] });
  assert.equal(retry.recorded, first.recorded);
  assert.deepEqual(retry.messages, []);
  assert.equal(retry.pending, false);
});

test('an invalid acknowledgement cannot partially commit a member report', async (t) => {
  const { configuration, store } = setup(t);
  const task = startMessaging(store, configuration.createMember(memberInput()));
  const { channel } = taskChannel(store, task.id, new AbortController().signal, () => 'test-plan');
  channel.setAvailable(true);
  await assert.rejects(
    channel.exchange({ message: messageInput('first', 'report'), acknowledge: [999] }),
    /Unknown message/,
  );
  assert.equal(store.progress(task.id).revision, task.revision);
  assert.deepEqual(store.messages(task.id, 0, 10), []);
});

test('stores and pages messages by task revision while preserving task progress and pending questions', (t) => {
  const { directory, configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const task = startMessaging(store, member);
  const report = store.sendMessage(task.id, 'member', messageInput('report', 'report'));
  const question = store.sendMessage(task.id, 'member', messageInput('question', 'question'));
  const decision = store.sendMessage(
    task.id,
    'leader',
    messageInput('decision', 'decision', {
      replyTo: question.sequence,
    }),
  );
  assert.deepEqual(store.exchangeMessages(task.id, []).messages, []);
  assert.equal(decision.recipient, 'leader');
  const instruction = store.sendMessage(
    task.id,
    'leader',
    messageInput('instruction', 'instruction'),
  );
  const another = store.sendMessage(task.id, 'member', messageInput('info', 'information'));
  assert.equal(store.activity(task.id, 1).reportCount, 1);
  assert.deepEqual(store.activity(task.id, 1).messages, [
    report,
    question,
    decision,
    instruction,
    another,
  ]);
  const reopened = createTaskStore(directory, projectId);
  assert.deepEqual(reopened.messages(task.id, question.sequence, 2), [decision, instruction]);
  assert.deepEqual(store.sendMessage(task.id, 'member', messageInput('report', 'report')), report);
  assert.throws(
    () => store.sendMessage(task.id, 'member', messageInput('report', 'information')),
    /request conflict/i,
  );
  const current = store.get(task.id);
  assert.equal(current.revision, another.sequence);
  assert.equal(current.progressMessage, task.progressMessage);
  assert.equal(current.phase, task.phase);
  const activity = store.activity(task.id, 1);
  assert.deepEqual(activity.messages, reopened.activity(task.id, 1).messages);
  assert.equal(activity.reportCount, 1);
  assert.equal(activity.events.length, 1);
  assert.equal(activity.events[0].message, task.progressMessage);
  assert.deepEqual(store.recentEvents(task.id, 1), activity.events);
  const batch = store.progressBatch([task.id], [task.revision], 1);
  assert.deepEqual(batch[0].activity, activity);
  assert.equal(batch[0].progress.revision, another.sequence);
  assert.equal(store.progressBatch([task.id], [current.revision], 1)[0].activity, undefined);
  const outside = createTaskStore(directory, 'other-project');
  assert.throws(() => outside.messages(task.id, 0, 100), /Unknown task/);
  assert.throws(() => outside.exchangeMessages(task.id, []).messages, /Unknown task/);
  assert.throws(() => outside.activity(task.id, 1), /Unknown task/);
  assert.throws(
    () => outside.sendMessage(task.id, 'leader', messageInput('x', 'instruction')),
    /Unknown task/,
  );
});

test('offers at most ten messages once, confirms receipts idempotently and closes questions on reply', (t) => {
  const { configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const task = startMessaging(store, member);
  const leaderQuestion = store.sendMessage(task.id, 'leader', messageInput('question', 'question'));
  for (let index = 0; index < 10; index += 1) {
    store.sendMessage(task.id, 'leader', messageInput('instruction-' + index, 'instruction'));
  }
  assert.throws(
    () => store.exchangeMessages(task.id, [leaderQuestion.sequence]).messages,
    /not been offered/,
  );
  assert.throws(
    () =>
      store.sendMessage(
        task.id,
        'member',
        messageInput('premature-answer', 'answer', {
          replyTo: leaderQuestion.sequence,
        }),
      ),
    /cannot be answered/,
  );
  const offered = store.exchangeMessages(task.id, []).messages;
  assert.equal(offered.length, 10);
  assert.ok(offered.every((message) => message.status === 'offered'));
  assert.equal(offered[0].sequence, leaderQuestion.sequence);
  const revision = store.get(task.id).revision;
  assert.throws(
    () => store.exchangeMessages(task.id, [leaderQuestion.sequence, 999]).messages,
    /Unknown message/,
  );
  assert.equal(store.get(task.id).revision, revision);
  const answer = store.sendMessage(
    task.id,
    'member',
    messageInput('answer', 'answer', {
      replyTo: leaderQuestion.sequence,
    }),
  );
  assert.equal(answer.status, 'acknowledged');
  const second = store.exchangeMessages(task.id, [
    leaderQuestion.sequence,
    offered[1].sequence,
  ]).messages;
  assert.equal(second.length, 1);
  assert.equal(second[0].status, 'offered');
  const nextRevision = store.get(task.id).revision;
  assert.deepEqual(
    store.exchangeMessages(task.id, [leaderQuestion.sequence, offered[1].sequence]).messages,
    [],
  );
  assert.equal(store.get(task.id).revision, nextRevision);
  const messages = store.messages(task.id, 0, 100);
  assert.equal(messages[0].status, 'replied');
  assert.equal(messages[1].status, 'acknowledged');
  assert.equal(messages.length, 12);
  const ownQuestion = store.sendMessage(
    task.id,
    'member',
    messageInput('own-question', 'question'),
  );
  const decision = store.sendMessage(
    task.id,
    'leader',
    messageInput('decision', 'decision', {
      replyTo: ownQuestion.sequence,
    }),
  );
  const reply = store.sendMessage(
    task.id,
    'leader',
    messageInput('reply', 'answer', {
      replyTo: ownQuestion.sequence,
    }),
  );
  assert.deepEqual(
    store.messages(task.id, ownQuestion.sequence - 1, 3).map((message) => message.status),
    ['replied', 'replied', 'queued'],
  );
  assert.deepEqual(
    store.exchangeMessages(task.id, []).messages.map((message) => message.sequence),
    [reply.sequence],
  );
  assert.ok(
    store
      .messages(task.id, 0, 100)
      .every((message) => message.sequence !== decision.sequence || message.status === 'replied'),
  );
  assert.throws(
    () =>
      store.sendMessage(
        task.id,
        'leader',
        messageInput('other-answer', 'answer', {
          replyTo: ownQuestion.sequence,
        }),
      ),
    /cannot be answered/,
  );
  const events = store.events(task.id, 0);
  assert.equal(events.length, store.get(task.id).revision);
  assert.deepEqual(
    events.map((event) => event.sequence),
    events.map((_, index) => index + 1),
  );
  assert.ok(
    events
      .filter((event) => event.kind === 'communication' || event.kind === 'receipt')
      .every((event) => event.message !== 'own-question'),
  );
});

test('a last-minute instruction is visible as a delivery limitation even after the message cursor advanced', (t) => {
  const { configuration, store } = setup(t);
  const task = startMessaging(store, configuration.createMember(memberInput()));
  const instruction = store.sendMessage(task.id, 'leader', messageInput('late', 'instruction'));
  const submitted = submitRunning(store, task.id);
  assert.equal(submitted.status, 'submitted');
  assert.equal(submitted.delivery.content, 'Delivered');
  assert.match(submitted.delivery.limitations[0], /任务进展/u);
  assert.deepEqual(store.get(task.id).delivery, submitted.delivery);
  assert.equal(store.messages(task.id, 0, 1)[0].status, 'expired');
  assert.deepEqual(store.messages(task.id, instruction.sequence, 10), []);
});

test('expires or cancels pending messages during the same lifecycle change without resending offered ones', (t) => {
  const { configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const unsupported = startMessaging(store, member, 'unsupported', false);
  assert.throws(
    () => store.sendMessage(unsupported.id, 'leader', messageInput('unsupported', 'instruction')),
    /messaging unavailable/i,
  );

  for (const ending of ['cancelled', 'failed']) {
    const task = startMessaging(store, member, ending);
    const originalInput = messageInput('offered', 'instruction');
    const offered = store.sendMessage(task.id, 'leader', originalInput);
    store.exchangeMessages(task.id, []);
    const queued = store.sendMessage(task.id, 'leader', messageInput('queued', 'instruction'));
    const question = store.sendMessage(task.id, 'member', messageInput('question', 'question'));
    const before = store.get(task.id);
    assert.throws(
      () =>
        store.change(task.id, (current) => {
          const change = transition(current, 'failed', 'finished', 'invalid');
          change.state.snapshot = {};
          return change;
        }),
      /memberName/,
    );
    assert.deepEqual(store.get(task.id), before);
    assert.deepEqual(
      store.messages(task.id, 0, 100).map((message) => message.status),
      ['offered', 'queued', 'acknowledged'],
    );
    const changed = store.change(task.id, (current) =>
      ending === 'cancelled'
        ? requestCancellation(current)
        : transition(current, 'failed', 'finished', 'failure'),
    );
    assert.equal(changed.revision, before.revision + 4);
    assert.deepEqual(changed, store.get(task.id));
    const closed = ending === 'cancelled' ? 'cancelled' : 'expired';
    assert.deepEqual(
      store.messages(task.id, 0, 100).map((message) => [message.sequence, message.status]),
      [
        [offered.sequence, 'unknown'],
        [queued.sequence, closed],
        [question.sequence, closed],
      ],
    );
    assert.equal(store.sendMessage(task.id, 'leader', originalInput).status, 'unknown');
    assert.throws(
      () => store.sendMessage(task.id, 'leader', messageInput('later', 'instruction')),
      /running task/,
    );
    assert.throws(() => store.exchangeMessages(task.id, []).messages, /running task/);
  }
});

test('serializes message requests and delivery claims across independent processes', async (t) => {
  const { directory, configuration, store } = setup(t);
  const member = configuration.createMember(memberInput());
  const task = startMessaging(store, member);
  for (let index = 0; index < 12; index += 1) {
    store.sendMessage(task.id, 'leader', messageInput('instruction-' + index, 'instruction'));
  }
  const taskStoreUrl = new URL('../../../src/storage/tasks/store.ts', import.meta.url).href;
  const script = `
    import { createTaskStore } from ${JSON.stringify(taskStoreUrl)};
    const store = createTaskStore(process.argv[1], 'project');
    const message = store.sendMessage('task', 'member', {
      requestId: 'shared', kind: 'report', text: 'Report'
    });
    const received = store.exchangeMessages('task', []).messages;
    process.stdout.write(JSON.stringify({ message, received }));
  `;
  const run = promisify(execFile);
  const outputs = await Promise.all(
    Array.from({ length: 2 }, async () => {
      const { stdout } = await run(
        process.execPath,
        ['--input-type=module', '-e', script, directory],
        { timeout: 10000 },
      );

      return JSON.parse(stdout);
    }),
  );
  assert.equal(outputs[0].message.sequence, outputs[1].message.sequence);
  assert.equal(store.activity(task.id, 1).reportCount, 1);
  assert.deepEqual(
    outputs.map(({ received }) => received.length).sort((a, b) => a - b),
    [2, 10],
  );
  const sequences = outputs.flatMap(({ received }) => received.map(({ sequence }) => sequence));
  assert.equal(new Set(sequences).size, 12);
  assert.deepEqual(store.exchangeMessages(task.id, []).messages, []);
  assert.equal(store.messages(task.id, 0, 100).length, 13);
  assert.equal(store.get(task.id).revision, task.revision + 25);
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
