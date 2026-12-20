import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { memberInput } from '../../support/member.mjs';
import { context, failTool, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

test('a failed card receipt leaves the reused task intact without dispatching a new task', async (t) => {
  const { connection, directory, member, members, project } = await setupTeam(t);
  const meta = context(project);
  const first = request(member.id, 'reused');
  const started = await connection.invoke('team_start', first, meta);
  const id = started.structuredContent.taskId;
  await waitFor(connection, id, meta, settled);
  const second = members.create(memberInput('新成员'));
  mkdirSync(join(directory, 'task-cards.sqlite'));
  await failTool(
    connection,
    'team_start_group',
    {
      title: '保存失败',
      tasks: [first, request(second.id, 'new')],
    },
    meta,
  );
  assert.equal(members.references(second.id).tasks, 0);
  assert.deepEqual(members.bindings(second.id), []);
  assert.equal(
    (await connection.invoke('team_get', { taskId: id }, meta)).structuredContent.status,
    'submitted',
  );
});

test('reopens mixed and reordered cards without changing task membership or granting other threads access', async (t) => {
  const { connection, member, members, project, other, open } = await setupTeam(t);
  const meta = context(project);
  const [a, b, c] = [
    member,
    members.create(memberInput('乙')),
    members.create(memberInput('丙')),
  ].map((person, i) => request(person.id, 'reuse-' + i));
  const start = async (tasks) => {
    const result = await connection.invoke('team_start_group', { title: '复用任务', tasks }, meta);
    return result.structuredContent.tasks.map((task) => task.taskId);
  };
  const original = await start([a, b]);
  const mixed = await start([b, c]);
  const reordered = await start([c, b]);
  assert.equal(original[1], mixed[0]);
  assert.deepEqual(reordered, mixed.toReversed());
  assert.deepEqual(await start([b, c]), mixed);
  const ids = [...new Set([...original, ...mixed])];
  assert.equal(ids.length, 3);
  for (const taskId of ids) {
    const done = await waitFor(connection, taskId, meta, settled);
    await connection.invoke(
      'team_review',
      {
        taskId,
        reviewToken: done.reviewToken,
        ...verdict(done.revision),
      },
      meta,
    );
  }
  const fresh = await open();
  const progress = (taskIds) => ({ taskIds, afterRevisions: taskIds.map(() => 1) });
  for (const card of [original, mixed, reordered]) {
    const result = await fresh.invoke('team_group_progress', progress(card), meta);
    assert.deepEqual(
      result.structuredContent.updates.map((task) => [task.taskId, task.status]),
      card.map((id) => [id, 'accepted']),
    );
  }
  for (const forged of [
    original.toReversed(),
    [original[0], mixed[1]],
    ids,
    [mixed[1], mixed[1]],
  ]) {
    await failTool(fresh, 'team_group_progress', progress(forged), meta);
  }
  for (const foreign of [context(project, 'other-thread'), context(other)]) {
    await failTool(fresh, 'team_group_progress', progress(mixed), foreign);
  }
  await failTool(fresh, 'team_progress', { taskId: mixed[0], memberId: b.memberId }, meta);
  const single = await connection.invoke('team_start', b, meta);
  assert.equal(single.structuredContent.taskId, mixed[0]);
  const saved = await fresh.invoke(
    'team_progress',
    { taskId: mixed[0], memberId: b.memberId },
    meta,
  );
  assert.equal(saved.structuredContent.status, 'accepted');
  await failTool(fresh, 'team_progress', { taskId: mixed[0], memberId: c.memberId }, meta);
  assert.equal((await fresh.invoke('team_list', {}, meta)).structuredContent.items.length, 3);
});

test('restores only the original ordered card in its project and thread without another start', async (t) => {
  const { connection, member, members, project, other, open } = await setupTeam(t);
  const meta = context(project);
  const people = [member, members.create(memberInput('复核')), members.create(memberInput('测试'))];
  const group = await connection.invoke(
    'team_start_group',
    {
      title: '重开卡片',
      tasks: people.map((person, i) => request(person.id, 'restore-' + i)),
    },
    meta,
  );
  const taskIds = group.structuredContent.tasks.map((task) => task.taskId);
  const single = await connection.invoke('team_start', request(member.id, 'single'), meta);
  const taskId = single.structuredContent.taskId;
  for (const id of [...taskIds, taskId]) {
    const done = await waitFor(connection, id, meta, settled);
    await connection.invoke(
      'team_review',
      {
        taskId: id,
        reviewToken: done.reviewToken,
        ...verdict(done.revision),
      },
      meta,
    );
  }
  const fresh = await open();
  const args = { taskIds, afterRevisions: [1, 1, 1] };
  for (const foreign of [context(project, 'another-thread'), context(other)]) {
    await failTool(fresh, 'team_group_progress', args, foreign);
    await failTool(fresh, 'team_progress', { taskId, memberId: member.id }, foreign);
  }
  for (const ids of [
    taskIds.slice(0, 2),
    taskIds.toReversed(),
    [taskIds[0], taskId, taskIds[2]],
    [taskIds[0], taskIds[1], taskIds[1]],
  ]) {
    await failTool(
      fresh,
      'team_group_progress',
      { taskIds: ids, afterRevisions: ids.map(() => 1) },
      meta,
    );
  }
  await failTool(fresh, 'team_progress', { taskId: taskIds[0], memberId: member.id }, meta);
  await failTool(fresh, 'team_progress', { taskId, memberId: people[1].id }, meta);
  await failTool(
    connection,
    'team_group_progress',
    { ...args, groupToken: group._meta.groupToken, taskIds: taskIds.toReversed() },
    meta,
  );

  for (const groupToken of [group._meta.groupToken, undefined]) {
    const response = await fresh.invoke('team_group_progress', { ...args, groupToken }, meta);
    const { updates } = response.structuredContent;
    assert.deepEqual(
      updates.map((item) => item.taskId),
      taskIds,
    );
    assert.ok(updates.every((item) => item.status === 'accepted' && item.review));
    assert.doesNotMatch(JSON.stringify(updates), /reviewToken|sessionId|threadId|instructions/);
    const unchanged = await fresh.invoke(
      'team_group_progress',
      {
        taskIds,
        afterRevisions: updates.map((item) => item.revision),
      },
      meta,
    );
    assert.deepEqual(unchanged.structuredContent.updates, []);
  }
  for (const cardToken of [single._meta.cardToken, undefined]) {
    const result = await fresh.invoke(
      'team_progress',
      { taskId, cardToken, memberId: member.id },
      meta,
    );
    assert.equal(result.structuredContent.status, 'accepted');
  }
  assert.equal((await fresh.invoke('team_list', {}, meta)).structuredContent.items.length, 4);
});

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
