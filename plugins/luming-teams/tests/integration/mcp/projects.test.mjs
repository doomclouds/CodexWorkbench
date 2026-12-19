import assert from 'node:assert/strict';
import { mkdirSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { context, failTool, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

test('a replacement directory cannot inherit tasks, deliveries, deduplication or sessions', async (t) => {
  const { project, directory, member, members, connection, open } = await setupTeam(t);
  const original = context(project);
  const input = request(member.id, 'same-request');
  const first = await connection.invoke('team_start', input, original);
  const { taskId } = first.structuredContent;
  const delivery = await waitFor(connection, taskId, original, settled);
  assert.equal(delivery.status, 'submitted');
  const [binding] = members.bindings(member.id);
  const held = await open();
  await held.invoke('team_get', { taskId }, original);
  await connection.close();
  renameSync(project, project + '-old');
  mkdirSync(project);

  const fresh = await open();
  const next = context(project, 'next-thread');
  await failTool(held, 'team_get', { taskId }, original);
  await failTool(held, 'team_get', { taskId }, next);
  for (const meta of [original, next]) {
    const list = await fresh.invoke('team_list', {}, meta);
    assert.deepEqual(list.structuredContent.items, []);
    await failTool(fresh, 'team_get', { taskId }, meta);
    await failTool(fresh, 'team_wait', { taskId }, meta);
    await failTool(
      fresh,
      'team_review',
      {
        taskId,
        reviewToken: delivery.reviewToken,
        ...verdict(delivery.revision),
      },
      meta,
    );
  }
  const second = await fresh.invoke('team_start', input, next);
  assert.notEqual(second.structuredContent.taskId, taskId);
  const result = await waitFor(fresh, second.structuredContent.taskId, next, settled);
  assert.equal(result.status, 'submitted');
  const record = createTeamTasks({ directory, project }).get(result.taskId);
  assert.notEqual(record.sessionId, binding.sessionId);
  assert.notEqual(record.projectId, binding.key.projectId);
  assert.equal(members.bindings(member.id).length, 2);
});

test('path-only history stays on disk but is never claimed by a new binding', async (t) => {
  const { project, directory, member, members, connection, open } = await setupTeam(t);
  const meta = context(project);
  const input = request(member.id, 'path-only');
  const original = await connection.invoke('team_start', input, meta);
  const { taskId } = original.structuredContent;
  await waitFor(connection, taskId, meta, settled);
  await connection.close();
  const [prior] = members.bindings(member.id);
  {
    using db = new DatabaseSync(join(directory, 'bindings.sqlite'));
    db.prepare('UPDATE tasks SET project_id = ? WHERE id = ?').run(project, taskId);
    db.prepare('UPDATE session_bindings SET project_id = ? WHERE session_id = ?').run(
      project,
      prior.sessionId,
    );
  }
  const fresh = await open();
  await failTool(fresh, 'team_get', { taskId }, meta);
  const started = await fresh.invoke('team_start', input, meta);
  const next = await waitFor(fresh, started.structuredContent.taskId, meta, settled);
  assert.equal(next.status, 'submitted');
  assert.notEqual(next.taskId, taskId);
  const bindings = members.bindings(member.id);
  assert.equal(bindings.length, 2);
  assert.ok(
    bindings.some((item) => item.key.projectId === project && item.sessionId === prior.sessionId),
  );
  using db = new DatabaseSync(join(directory, 'bindings.sqlite'), { readOnly: true });
  assert.equal(
    db.prepare('SELECT project_id FROM tasks WHERE id = ?').get(taskId).project_id,
    project,
  );
});

test('one thread shares grants across aliases but a redirected alias cannot reuse them', async (t) => {
  const { project, directory, other, member, connection, open } = await setupTeam(t);
  const alias = join(directory, 'alias');
  symlinkSync(project, alias, 'junction');
  const direct = context(project);
  const indirect = context(alias);
  const input = request(member.id, 'same-project');
  const first = await connection.invoke('team_start', input, indirect);
  const { taskId } = first.structuredContent;
  const delivery = await waitFor(connection, taskId, direct, settled);
  const progress = { taskId, cardToken: first._meta.cardToken };
  assert.equal(
    (await connection.invoke('team_progress', progress, direct)).structuredContent.status,
    'submitted',
  );
  const review = { taskId, reviewToken: delivery.reviewToken, ...verdict(delivery.revision) };
  await failTool(connection, 'team_review', review, context(alias, 'unrelated'));
  await failTool(await open(), 'team_review', review, indirect);
  writeFileSync(join(project, 'edit.txt'), 'ordinary edit');
  const accepted = await connection.invoke('team_review', review, indirect);
  assert.equal(accepted.structuredContent.status, 'accepted');
  const replay = await (await open()).invoke('team_start', input, direct);
  assert.equal(replay.structuredContent.taskId, taskId);

  unlinkSync(alias);
  symlinkSync(other, alias, 'junction');
  await failTool(connection, 'team_progress', progress, indirect);
  assert.equal(
    (await connection.invoke('team_progress', progress, direct)).structuredContent.status,
    'accepted',
  );
});
