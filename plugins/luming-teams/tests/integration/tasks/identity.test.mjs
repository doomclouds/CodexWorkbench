import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { memberInput } from '../../support/member.mjs';
import { request } from '../../support/task.mjs';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-identity-'));
  const project = join(directory, 'project');
  const other = join(directory, 'other');
  mkdirSync(project);
  mkdirSync(other);
  const { members, provider } = createTeamConfiguration(directory);
  const current = provider.get(defaultProviderId);
  const entryPath = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
  provider.update(current.id, current.revision, { settings: { ...current.settings, entryPath } });
  const member = members.create(memberInput());
  const tasks = createTeamTasks({ directory, project });
  t.after(async () => {
    await tasks.drain();
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  });

  return { directory, project, other, members, memberId: member.id, tasks };
}

test('a bound project cannot be redirected into another member session', async (t) => {
  const { directory, project, other, members, memberId, tasks } = setup(t);
  const existing = await createTeamSessions({ directory }).inspect({ project: other, memberId });
  renameSync(project, project + '-original');
  symlinkSync(other, project, 'junction');
  const { id } = tasks.start(request(memberId, 'redirect'));
  await tasks.drain();
  const task = tasks.get(id);
  assert.equal(task.status, 'failed');
  assert.equal(task.dispatchStartedAt, null);
  assert.equal(task.sessionId, null);
  assert.equal(task.delivery, null);
  assert.deepEqual(members.bindings(memberId), [existing.binding]);
});

test('a queued task rechecks the directory even if its canonical path is unchanged', async (t) => {
  const { project, members, memberId, tasks } = setup(t);
  const { id } = tasks.start(request(memberId, 'replaced'));
  renameSync(project, project + '-original');
  mkdirSync(project);
  await tasks.drain();
  const task = tasks.get(id);
  assert.equal(task.status, 'failed');
  assert.equal(task.dispatchStartedAt, null);
  assert.equal(task.sessionId, null);
  assert.deepEqual(members.bindings(memberId), []);
});

test('changing the returned task ID cannot redirect a failure or lose the next job', async (t) => {
  const { tasks, memberId } = setup(t);
  const first = tasks.start(request(memberId, 'interrupted', { instructions: '[[exit]]' }));
  const next = tasks.start(request(memberId, 'next'));
  const originalId = first.id;
  first.id = next.id;
  await tasks.drain();
  assert.equal(tasks.get(originalId).status, 'interrupted');
  assert.equal(tasks.get(next.id).status, 'submitted');
  assert.equal(tasks.events(originalId).at(-1).status, 'interrupted');
  assert.equal(tasks.events(next.id).at(-1).status, 'submitted');
});
