import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { memberInput } from '../../support/member.mjs';
import { request } from '../../support/task.mjs';

const entryPath = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-recovery-'));
  const project = join(directory, '项目');
  mkdirSync(join(project, 'src'), { recursive: true });
  writeFileSync(join(project, 'src', 'view.ts'), 'export const width = 320;');
  const { members, provider } = createTeamConfiguration(directory);
  const initial = provider.get(defaultProviderId);
  provider.update(initial.id, initial.revision, { settings: { ...initial.settings, entryPath } });
  const member = members.create(memberInput('执行成员'));
  const other = members.create(memberInput('已交付成员'));
  const independent = members.create(memberInput('并行成员'));
  const child = fork(new URL('../../support/task-worker.mjs', import.meta.url), [
    directory,
    project,
    member.id,
    other.id,
  ]);
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
    }
    try {
      await exited;
    } finally {
      rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  return { directory, project, member, independent, child, exited };
}

async function workerReady(child, exited) {
  const [ready] = await Promise.race([once(child, 'message'), exited]);
  assert.ok(ready?.activeId && ready?.queuedId && ready?.submittedId, 'Expected three task IDs.');

  return ready;
}

async function waitForDispatch(directory, project, taskId) {
  const tasks = createTeamTasks({ directory, project });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const task = tasks.get(taskId);
    if (task.status !== 'queued' && task.status !== 'running') {
      assert.fail('Task ended before the worker could be observed: ' + task.status);
    }
    if (task.status === 'running' && task.phase === 'tool_call') {
      assert.ok(task.dispatchStartedAt !== null);
      return task;
    }
    await delay(25);
  }
  assert.fail('Task did not dispatch before the deadline.');
}

test(
  'preserves active work in another process and identifies orphaned tasks after abnormal exit',
  { timeout: 30000 },
  async (t) => {
    const { directory, project, member, independent, child, exited } = setup(t);
    const { activeId, queuedId, submittedId } = await workerReady(child, exited);

    const running = await waitForDispatch(directory, project, activeId);
    const tasks = createTeamTasks({ directory, project });
    const submitted = tasks.get(submittedId);
    assert.equal(tasks.get(activeId).status, 'running');
    assert.equal(tasks.get(queuedId).status, 'queued');
    assert.equal(submitted.status, 'submitted');
    assert.ok(submitted.delivery?.content.includes('fixture:'));
    assert.equal(
      tasks.start(request(member.id, 'active', { instructions: '[[cancel-me]]' })).id,
      activeId,
    );
    assert.equal(tasks.start(request(member.id, 'queued')).id, queuedId);
    assert.throws(() =>
      tasks.start(request(member.id, 'active', { instructions: 'Conflicting request' })),
    );

    const contested = tasks.start(request(member.id, 'contested'));
    const busy = await tasks.wait(contested.id, 5000);
    assert.equal(busy.status, 'failed');
    assert.equal(busy.errorCode, 'member_busy');
    assert.equal(busy.dispatchStartedAt, null);

    const parallel = tasks.start(request(independent.id, 'parallel'));
    const delivered = await tasks.wait(parallel.id, 5000);
    assert.equal(delivered.status, 'submitted');
    assert.notEqual(delivered.sessionId, running.sessionId);
    await tasks.drain();
    assert.equal(tasks.get(activeId).status, 'running');
    assert.equal(tasks.get(queuedId).status, 'queued');

    assert.equal(child.kill(), true);
    await exited;
    assert.equal((await tasks.wait(activeId, 1000)).status, 'interrupted');
    tasks.recover();
    const interrupted = tasks.get(activeId);
    const abandoned = tasks.get(queuedId);
    assert.equal(interrupted.status, 'interrupted');
    assert.equal(interrupted.sessionId, running.sessionId);
    assert.equal(interrupted.dispatchStartedAt, running.dispatchStartedAt);
    assert.equal(abandoned.status, 'interrupted');
    assert.equal(abandoned.dispatchStartedAt, null);
    assert.deepEqual(tasks.get(submittedId), submitted);
    assert.deepEqual(tasks.get(parallel.id), delivered);
    assert.equal(tasks.get(contested.id).status, 'failed');

    const fresh = createTeamTasks({ directory, project });
    assert.deepEqual(fresh.get(activeId), interrupted);
    assert.deepEqual(fresh.get(queuedId), abandoned);
    assert.deepEqual(
      fresh.start(request(member.id, 'active', { instructions: '[[cancel-me]]' })),
      interrupted,
    );
  },
);

test(
  'cancels queued and dispatched tasks through a second process without restarting work',
  { timeout: 30000 },
  async (t) => {
    const { directory, project, child, exited } = setup(t);
    const { activeId, queuedId, submittedId } = await workerReady(child, exited);
    const running = await waitForDispatch(directory, project, activeId);
    const tasks = createTeamTasks({ directory, project });
    const submitted = tasks.get(submittedId);

    tasks.cancel(queuedId);
    const queued = tasks.get(queuedId);
    assert.equal(queued.status, 'cancelled');
    assert.equal(queued.dispatchStartedAt, null);
    tasks.cancel(activeId);
    const stopped = await tasks.wait(activeId, 5000);
    assert.equal(stopped.status, 'cancelled');
    assert.equal(stopped.stopReason, 'cancelled');
    assert.equal(stopped.dispatchStartedAt, running.dispatchStartedAt);
    assert.equal(stopped.sessionId, running.sessionId);
    assert.ok(stopped.cancelRequestedAt !== null);

    child.disconnect();
    assert.deepEqual(await exited, [0, null]);
    const fresh = createTeamTasks({ directory, project });
    assert.deepEqual(fresh.get(queuedId), queued);
    assert.deepEqual(fresh.get(activeId), stopped);
    assert.deepEqual(fresh.get(submittedId), submitted);
  },
);
