import assert from 'node:assert/strict';
import { mkdirSync, renameSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { context, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

async function panel(connection, meta) {
  const opened = await connection.invoke('team_manage', {}, meta);
  return async (command) => {
    const result = await connection.invoke(
      'team_admin',
      {
        adminToken: opened._meta.adminToken,
        command,
      },
      meta,
    );

    return result.structuredContent.value;
  };
}

test('administration displays only the current project name and does not expose historical project paths or identities', async (t) => {
  const { connection, directory, project, member } = await setupTeam(t);
  const sessions = createTeamSessions({ directory });
  for (const team of ['qa', 'release']) {
    const root = join(directory, team, 'app');
    mkdirSync(root, { recursive: true });
    await sessions.inspect({ project: root, memberId: member.id });
  }
  const command = await panel(connection, context(project));
  const catalog = await command({ action: 'catalog' });
  assert.equal(catalog.projectName, basename(project));
  assert.deepEqual(catalog.members[0].references, { bindings: 2, tasks: 0 });
  assert.doesNotMatch(
    JSON.stringify(catalog.members),
    /projects|projectId|sessionId|qa\/app|release\/app/u,
  );
  const root = join(directory, 'qa', 'app');
  renameSync(root, root + '-old');
  mkdirSync(root);
  await sessions.inspect({ project: root, memberId: member.id });
  const local = await panel(connection, context(root, 'new-root'));
  const updated = await local({ action: 'catalog' });
  assert.equal(updated.projectName, 'app');
  assert.deepEqual(updated.members[0].references, { bindings: 3, tasks: 0 });
  assert.doesNotMatch(
    JSON.stringify(updated.members),
    /projects|projectId|sessionId|qa\/app|release\/app/u,
  );
});

test('the actual model name and its opaque ID survive member edits in progress and history', async (t) => {
  const { connection, member, members, project, directory, open } = await setupTeam(t);
  const meta = context(project);
  const input = request(member.id, 'display');
  const start = await connection.invoke('team_start', input, meta);
  const { taskId } = start.structuredContent;
  const completed = await waitFor(connection, taskId, meta, settled);
  assert.equal(completed.status, 'submitted');
  members.update(member.id, member.revision, { modelId: 'model-large' });
  const progress = await connection.invoke(
    'team_progress',
    {
      taskId,
      cardToken: start._meta.cardToken,
    },
    meta,
  );
  const history = await panel(await open(), meta);
  const detail = await history({ action: 'detail', taskId });
  const snapshot = createTeamTasks({ directory, project }).get(taskId).snapshot;
  assert.equal(snapshot.actualModelName, 'Small');
  for (const item of [progress.structuredContent, detail]) {
    assert.equal(item.modelId, 'model-small');
    assert.equal(item.modelName, 'Small');
  }
});

test('a history cursor survives new arrivals and status changes before the next page', async (t) => {
  const { connection, member, project, directory } = await setupTeam(t);
  const tasks = createTeamTasks({ directory, project });
  const command = await panel(connection, context(project));
  const start = async (name) => {
    const { id } = tasks.start(request(member.id, name));
    await tasks.drain();
    const result = tasks.get(id);
    assert.equal(result.status, 'submitted');
    return result;
  };
  const original = await start('original');
  const newest = await start('newest');
  const filter = { action: 'groups', limit: 1 };
  const first = await command(filter);
  assert.equal(first.items[0].id, newest.id);
  assert.deepEqual(
    first.items[0].tasks.map(({ id }) => id),
    [newest.id],
  );
  assert.ok(first.hasMore);
  const after = { createdAt: newest.createdAt, id: newest.id };
  await start('arrival');
  tasks.review(newest.id, verdict(newest.revision));
  for (const page of [
    { ...filter, after },
    { ...filter, after, status: 'submitted' },
  ]) {
    const next = await command(page);
    assert.deepEqual(
      next.items.map((item) => item.id),
      [original.id],
    );
    assert.equal(next.hasMore, false);
  }
});
