import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createMemberRunner } from '../../../src/bootstrap/sessions.ts';
import { createTaskService } from '../../../src/core/tasks/service.ts';
import { bindProject } from '../../../src/storage/projects.ts';
import { taskOwnership } from '../../../src/storage/tasks/ownership.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';
import { memberInput } from '../../support/member.mjs';
import { request, verdict } from '../../support/task.mjs';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-task-'));
  const project = join(directory, '工作树');
  const other = join(directory, '另一个项目');
  mkdirSync(project);
  mkdirSync(other);
  const { members, provider } = createTeamConfiguration(directory);
  const initial = provider.get(defaultProviderId);
  const entryPath = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
  provider.update(initial.id, initial.revision, { settings: { ...initial.settings, entryPath } });
  const member = members.create(memberInput());
  const origin = { threadId: 'thread-A', turnId: 'turn-1', coordinatorModel: 'Astra' };
  const open = (root = project) => createTeamTasks({ directory, project: root, origin });
  const tasks = open();
  t.after(async () => {
    await tasks.drain();
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  });

  return { directory, project, members, provider, member, tasks, open, other };
}

async function toolCall(tasks, id) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const current = tasks.progress(id);
    if (current.phase === 'tool_call') {
      return;
    }

    await delay(20);
  }
  assert.fail('Expected a tool event');
}

test('queued work gets one immutable dispatch snapshot, its own delivery and a versioned review', async (t) => {
  const { directory, tasks, members, member, open } = setup(t);
  const input = request(member.id, 'one', { instructions: '[[tool]]' });
  const first = tasks.start(input);
  const second = tasks.start(request(member.id, 'two'));
  const locks = join(directory, 'locks', 'tasks');
  const before = readdirSync(locks);
  assert.equal(first.status, 'queued');
  assert.equal(tasks.start(input).id, first.id);
  assert.throws(() => tasks.start({ ...input, title: 'conflict' }), /conflict/i);
  assert.deepEqual(readdirSync(locks), before);
  assert.throws(() => tasks.review(first.id, verdict(first.revision)));
  const waiting = await tasks.wait(first.id, 0);
  assert.ok(['running', 'queued'].includes(waiting.status));
  members.update(member.id, member.revision, {
    name: '测试工程师',
    instructions: '检查回归。',
    modelId: 'model-large',
    reasoningEffort: 'high',
  });
  const a = await tasks.wait(first.id);
  const b = await tasks.wait(second.id);
  assert.equal(a.status, 'submitted');
  assert.equal(b.status, 'submitted');
  assert.equal(a.sessionId, b.sessionId);
  assert.equal(a.snapshot.memberRevision, 1);
  assert.equal(b.snapshot.memberRevision, 2);
  assert.equal(a.snapshot.actualModelId, 'model-small');
  assert.equal(b.snapshot.actualModelId, 'model-large');
  assert.equal(b.snapshot.actualReasoningEffort, 'high');
  assert.match(a.delivery.content, /前端工程师/u);
  assert.match(b.delivery.content, /检查回归。/u);
  assert.match(b.delivery.content, /确认焦点/u);
  assert.ok(!a.delivery.content.includes('fixture thought'));
  assert.equal(tasks.progress(a.id).delivery, undefined);
  assert.equal(tasks.list({ status: 'submitted', memberId: member.id }).length, 2);
  assert.ok(tasks.list().every((row) => !('snapshot' in row) && !('request' in row)));
  const events = tasks.events(a.id);
  assert.equal(events.filter((event) => event.phase === 'tool_call').length, 1);
  assert.deepEqual(
    events.map((event) => event.sequence),
    Array.from({ length: a.revision }, (_, index) => index + 1),
  );
  assert.deepEqual(tasks.events(a.id, a.revision - 1), events.slice(-1));
  assert.ok(!JSON.stringify(events).includes('[[tool]]'));
  assert.throws(() => tasks.review(a.id, verdict(1)), /revision/);
  const invalid = verdict(a.revision);
  invalid.checks.pop();
  assert.throws(() => tasks.review(a.id, invalid));
  assert.deepEqual(tasks.get(a.id), a);
  const accepted = open().review(a.id, verdict(a.revision));
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.review.reviewerModel, 'Astra');
  assert.equal(accepted.origin.threadId, 'thread-A');
  assert.deepEqual(accepted.delivery, a.delivery);
  assert.throws(() => tasks.review(a.id, verdict(accepted.revision, 'reject')));
  assert.throws(() => tasks.cancel(a.id));
  assert.deepEqual(tasks.start(input), accepted);
  assert.deepEqual(tasks.get(b.id), b);
});

test('rework preserves the rejected original and resumes only within its project and member', async (t) => {
  const { tasks, member, members, open, other } = setup(t);
  const input = request(member.id, 'original');
  const first = await tasks.wait(tasks.start(input).id);
  const next = request(member.id, 'again', {
    previousTaskId: first.id,
    relation: 'rework',
    instructions: '复验焦点',
  });
  assert.throws(() => tasks.start(next));
  const rejected = tasks.review(first.id, verdict(first.revision, 'reject'));
  assert.equal(rejected.status, 'rejected');
  const sibling = members.copy(member.id, '独立复核');
  assert.throws(() => tasks.start({ ...next, memberId: sibling.id }));
  assert.throws(() => tasks.start({ ...next, relation: 'retry' }));
  const foreign = open(other);
  assert.throws(() => foreign.start(next));
  assert.throws(() => foreign.get(first.id));
  assert.throws(() => foreign.review(first.id, verdict(first.revision)));
  assert.throws(() => foreign.events(first.id));
  assert.throws(() => foreign.cancel(first.id));
  assert.deepEqual(foreign.list(), []);
  const second = await tasks.wait(tasks.start(next).id);
  assert.notEqual(second.id, first.id);
  assert.equal(second.sessionId, first.sessionId);
  assert.equal(second.request.previousTaskId, first.id);
  assert.equal(tasks.review(second.id, verdict(second.revision)).status, 'accepted');
  assert.deepEqual(open().get(first.id), rejected);
});

test('failed, interrupted and truncated outputs cannot be reviewed or silently retried', async (t) => {
  const { tasks, member } = setup(t);
  for (const [marker, status, reason] of [
    ['refuse', 'failed', 'refusal'],
    ['limited', 'failed', 'max_tokens'],
    ['empty', 'failed', 'end_turn'],
    ['exit', 'interrupted', null],
  ]) {
    const input = request(member.id, marker, { instructions: '[[' + marker + ']]' });
    const task = await tasks.wait(tasks.start(input).id);
    assert.equal(task.status, status);
    assert.equal(task.stopReason, reason);
    assert.equal(task.delivery, null);
    if (marker === 'limited' || marker === 'exit') {
      assert.equal(task.partialOutput, 'partial fixture reply');
    }

    assert.throws(() => tasks.review(task.id, verdict(task.revision)));
    assert.deepEqual(tasks.start(input), task);
  }

  assert.equal(tasks.list().length, 4);
  const [parent] = tasks.list({ status: 'interrupted' });
  const retry = tasks.start(
    request(member.id, 'retry', { relation: 'retry', previousTaskId: parent.id }),
  );
  assert.equal((await tasks.wait(retry.id)).status, 'submitted');
  assert.equal(tasks.get(parent.id).status, 'interrupted');
});

test('confirmed cancellation, racing delivery and unconfirmed timeout have distinct outcomes', async (t) => {
  const { tasks, member, provider } = setup(t);
  for (const [marker, expected] of [
    ['cancel-me', 'cancelled'],
    ['race', 'submitted'],
    ['cancel-timeout', 'interrupted'],
  ]) {
    if (marker === 'cancel-timeout') {
      const current = provider.get(defaultProviderId);
      provider.update(current.id, current.revision, {
        settings: { ...current.settings, promptTimeoutMs: 1250 },
      });
    }
    const { id } = tasks.start(request(member.id, marker, { instructions: '[[' + marker + ']]' }));
    await toolCall(tasks, id);
    const waiting = await tasks.wait(id, 1);
    assert.equal(waiting.phase, 'tool_call');
    assert.equal(tasks.cancel(id).phase, 'cancelling');
    const result = await tasks.wait(id, 6000);
    assert.equal(result.status, expected);
    assert.ok(result.cancelRequestedAt);
    assert.equal(Boolean(result.delivery), expected === 'submitted');
    assert.equal(result.partialOutput, expected === 'submitted' ? null : 'partial fixture reply');
  }
});

async function waitForRequest(trace, method) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (existsSync(trace)) {
      const messages = readFileSync(trace, 'utf8').trim().split('\n').map(JSON.parse);
      if (messages.some((message) => message.method === method)) {
        return;
      }
    }

    await delay(10);
  }
  assert.fail('Expected ACP request ' + method);
}

test('task phases follow handshake and actual prompt activity for new and resumed sessions', async (t) => {
  const { directory, member, provider, tasks } = setup(t);
  const fixture = new URL('../../fixtures/acp-agent.mjs', import.meta.url).href;
  const entryPath = join(directory, 'phase-agent.mjs');
  const trace = join(directory, 'phase-trace');
  writeFileSync(
    entryPath,
    'process.env.LUMING_ACP_FIXTURE_PHASE_TRACE=' +
      JSON.stringify(trace) +
      ';await import(' +
      JSON.stringify(fixture) +
      ');',
  );
  const initial = provider.get(defaultProviderId);
  provider.update(initial.id, initial.revision, { settings: { ...initial.settings, entryPath } });

  for (const [method, phase] of [
    ['session/new', 'creating_session'],
    ['session/resume', 'resuming_session'],
  ]) {
    for (const path of [trace, trace + '.initialize', trace + '.open', trace + '.prompt']) {
      rmSync(path, { force: true });
    }
    const { id } = tasks.start(request(member.id, method));
    try {
      await waitForRequest(trace, 'initialize');
      assert.equal(tasks.progress(id).phase, 'connecting');
      writeFileSync(trace + '.initialize', '');
      await waitForRequest(trace, method);
      assert.equal(tasks.progress(id).phase, phase);
      writeFileSync(trace + '.open', '');
      await waitForRequest(trace, 'session/prompt');
      assert.equal(tasks.progress(id).phase, 'prompting');
      writeFileSync(trace + '.prompt', '');
      assert.equal((await tasks.wait(id)).status, 'submitted');
      assert.ok(tasks.events(id).some((event) => event.phase === 'working'));
    } finally {
      for (const release of ['initialize', 'open', 'prompt']) {
        writeFileSync(trace + '.' + release, '');
      }
      await tasks.drain();
    }
  }
});

test('a failed cancellation-control read retains only partial reply text when cancellation is confirmed', async (t) => {
  const { directory, project, member } = setup(t);
  const runner = createMemberRunner({ directory });
  const boundProject = bindProject(project);
  const store = createTaskStore(directory, boundProject.id);
  let failRead = false;
  const tasks = createTaskService(
    boundProject.id,
    {
      ...store,
      progress(id) {
        if (failRead) {
          throw new Error('fixture control read failed');
        }

        return store.progress(id);
      },
    },
    {
      ...taskOwnership(directory),
      async run(memberId, text, observer) {
        await runner.prompt({ project: boundProject, memberId }, text, observer);
      },
    },
    {},
  );

  try {
    const { id } = tasks.start(
      request(member.id, 'control-read', { instructions: '[[cancel-me]]' }),
    );
    await toolCall(store, id);
    failRead = true;
    const result = await tasks.wait(id, 6000);
    assert.equal(result.status, 'failed');
    assert.equal(result.errorCode, 'control_read_failed');
    assert.equal(result.partialOutput, 'partial fixture reply');
    assert.equal(result.delivery, null);
  } finally {
    await tasks.drain();
  }
});

test('disabled or cancelled work never sends a prompt and historical tasks protect members', async (t) => {
  const { tasks, members, member } = setup(t);
  const first = tasks.start(request(member.id, 'cancel'));
  assert.equal(tasks.cancel(first.id).status, 'cancelled');
  assert.throws(() => members.remove(member.id, member.revision));
  members.update(member.id, member.revision, { enabled: false });
  const failed = await tasks.wait(tasks.start(request(member.id, 'disabled')).id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.dispatchStartedAt, null);
  assert.deepEqual(members.bindings(member.id), []);
  const invalid = request(member.id, 'bad');
  assert.throws(() => tasks.start({ ...invalid, acceptanceCriteria: [] }));
  assert.throws(() =>
    tasks.start({
      ...invalid,
      acceptanceCriteria: [invalid.acceptanceCriteria[0], invalid.acceptanceCriteria[0]],
    }),
  );
  assert.throws(() => tasks.start({ ...invalid, scope: { access: 'write', paths: [] } }));
  assert.throws(() =>
    tasks.start({ ...invalid, references: [{ kind: 'file', path: '../outside' }] }),
  );
  assert.throws(() => tasks.start({ ...invalid, memberId: 'x\uD800' }));
  assert.equal(tasks.list().length, 2);
});
