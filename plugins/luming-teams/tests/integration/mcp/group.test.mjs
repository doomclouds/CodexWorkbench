import assert from 'node:assert/strict';
import { test } from 'node:test';
import { memberInput } from '../../support/member.mjs';
import { context, failTool, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

test('invalid, conflicting or disabled group entries leave no partial task or session', async (t) => {
  const { connection, member, members, project } = await setupTeam(t);
  const meta = context(project);
  const disabled = members.create(memberInput('停用', { enabled: false }));
  const a = request(member.id, 'a');
  for (const b of [
    request(disabled.id, 'b'),
    request(member.id, 'b'),
    request(disabled.id, 'a'),
    request(disabled.id, 'b', { scope: { access: 'read-only', paths: ['../'] } }),
  ]) {
    await failTool(connection, 'team_start_group', { title: '并行', tasks: [a, b] }, meta);
  }
  assert.deepEqual((await connection.invoke('team_list', {}, meta)).structuredContent.items, []);
  assert.deepEqual(members.bindings(member.id), []);
  const other = members.create(memberInput('新同事'));
  const old = await connection.invoke('team_start', a, meta);
  await failTool(
    connection,
    'team_start_group',
    { title: '并行', tasks: [request(other.id, 'other'), { ...a, title: '改变内容' }] },
    meta,
  );
  assert.equal((await connection.invoke('team_list', {}, meta)).structuredContent.items.length, 1);
  assert.deepEqual(members.bindings(other.id), []);
  await waitFor(connection, old.structuredContent.taskId, meta, settled);
});

test('group request replay, mixed outcomes, redaction, incremental updates and isolated receipts', async (t) => {
  const { connection, member, members, project, other, open } = await setupTeam(t);
  const meta = context(project);
  const people = [
    member,
    ...['测试', '审查', '架构'].map((name) => members.create(memberInput(name))),
  ];
  const input = {
    title: '团队审查',
    tasks: people.map((person, i) =>
      request(person.id, 'key' + i, {
        instructions: ['[[activity]]', '[[tool]]', '[[exit]]', '[[cancel-me]]'][i],
      }),
    ),
  };
  const initial = await connection.invoke('team_start_group', input, meta);
  const tasks = initial.structuredContent.tasks;
  const ids = tasks.map((task) => task.taskId);
  assert.equal(new Set(ids).size, 4);
  assert.deepEqual(
    tasks.map((task) => task.memberId),
    people.map((person) => person.id),
  );

  for (const task of tasks) {
    assert.ok(task.events.length > 0);
    assert.ok(task.events.every((event) => event.sequence <= task.revision));
  }
  const replay = await (await open()).invoke('team_start_group', input, meta);
  assert.deepEqual(
    replay.structuredContent.tasks.map((task) => task.taskId),
    ids,
  );
  assert.equal((await connection.invoke('team_list', {}, meta)).structuredContent.items.length, 4);
  const args = { groupToken: initial._meta.groupToken, afterRevisions: [0, 0, 0, 0] };
  for (const foreign of [context(project, 'other-thread'), context(other)]) {
    await failTool(connection, 'team_group_progress', args, foreign);
  }
  await failTool(await open(), 'team_group_progress', args, meta);
  await failTool(connection, 'team_group_progress', { ...args, afterRevisions: [1] }, meta);
  const read = async (revisions) =>
    (await connection.invoke('team_group_progress', { ...args, afterRevisions: revisions }, meta))
      .structuredContent.updates;
  await waitFor(connection, ids[3], meta, (x) => x.phase === 'tool_call');
  await connection.invoke('team_cancel', { taskId: ids[3] }, meta);
  const done = await Promise.all(ids.map((id) => waitFor(connection, id, meta, settled)));
  assert.deepEqual(
    done.map((item) => item.status),
    ['submitted', 'submitted', 'interrupted', 'cancelled'],
  );
  const updates = await read(args.afterRevisions);
  assert.deepEqual(
    updates.map((item) => item.taskId),
    ids,
  );
  assert.equal(updates[0].events.at(-1).sequence, updates[0].revision);
  assert.ok(updates[0].events.length <= 6);
  assert.doesNotMatch(
    JSON.stringify(updates),
    /SECRET|fixture thought|reviewToken|partialOutput|sessionId|rawInput|toolCallId/,
  );
  const reviews = done.slice(0, 2).map((item) => ({
    taskId: item.taskId,
    reviewToken: item.reviewToken,
    ...verdict(item.revision),
  }));
  await failTool(
    connection,
    'team_review',
    { ...reviews[1], reviewToken: reviews[0].reviewToken },
    meta,
  );
  await connection.invoke('team_review', reviews[0], meta);
  const delta = await read(updates.map((item) => item.revision));
  assert.deepEqual(
    delta.map((item) => [item.taskId, item.status]),
    [[ids[0], 'accepted']],
  );
  assert.deepEqual(
    await read([delta[0].revision, ...updates.slice(1).map((item) => item.revision)]),
    [],
  );
  await connection.invoke('team_review', reviews[1], meta);
  const panel = await connection.invoke('team_manage', {}, meta);
  const groups = (
    await connection.invoke(
      'team_admin',
      {
        adminToken: panel._meta.adminToken,
        command: { action: 'groups', limit: 10, status: 'cancelled' },
      },
      meta,
    )
  ).structuredContent.value;
  assert.equal(groups.hasMore, false);
  assert.equal(groups.items.length, 1);
  assert.equal(groups.items[0].title, input.title);
  assert.deepEqual(
    groups.items[0].tasks.map(({ id, status }) => [id, status]),
    [
      [ids[0], 'accepted'],
      [ids[1], 'accepted'],
      [ids[2], 'interrupted'],
      [ids[3], 'cancelled'],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(groups),
    /SECRET|fixture thought|reviewToken|sessionId|projectId/,
  );
  const exact = async (groupId) =>
    (
      await connection.invoke(
        'team_admin',
        {
          adminToken: panel._meta.adminToken,
          command: { action: 'groups', limit: 1, groupId },
        },
        meta,
      )
    ).structuredContent.value;
  assert.deepEqual(await exact(ids[0]), groups);
  assert.deepEqual(await exact(ids[1]), { items: [], hasMore: false });
  const detail = (
    await connection.invoke(
      'team_admin',
      { adminToken: panel._meta.adminToken, command: { action: 'detail', taskId: ids[0] } },
      meta,
    )
  ).structuredContent.value;
  assert.ok(detail.events.some((event) => event.kind === 'tool_started'));
  assert.ok(detail.events.some((event) => event.kind === 'tool_failed'));
  assert.ok(detail.events.every((event) => event.sequence <= detail.revision));
  assert.doesNotMatch(JSON.stringify(detail.events), /SECRET|fixture thought|rawInput|toolCallId/);
});
