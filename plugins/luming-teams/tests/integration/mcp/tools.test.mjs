import { teamsVersion } from '../../../src/contracts/version.ts';
import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { memberInput } from '../../support/member.mjs';
import {
  adminHtml,
  cardHtml,
  context,
  failTool,
  settled,
  setupTeam,
  waitFor,
} from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

function assertCardSummary(task) {
  for (const key of [
    'delivery',
    'partialOutput',
    'reviewToken',
    'snapshot',
    'sessionId',
    'providerId',
    'instructions',
    'request',
  ]) {
    assert.ok(!(key in task), 'Card summary exposed ' + key);
  }
}

function listContains(task, rows) {
  return rows.items.some((item) => (item.taskId ?? item.id) === task.taskId);
}

test('advertises the exact tools, app visibility and searchable stable member resources', async (t) => {
  const { connection, member, members, directory, project } = await setupTeam(t);
  const qa = members.create(
    memberInput('测试工程师', { sortOrder: 1, description: '负责回归验证' }),
  );
  members.create(memberInput('停用成员', { enabled: false }));
  const capabilities = connection.client.getServerCapabilities();
  assert.equal(capabilities.extensions['openai/mentions'].searchTool, 'team_mentions');
  assert.ok('codex/sandbox-state' in capabilities.experimental);

  const { tools } = await connection.client.listTools();
  const names = tools.map((tool) => tool.name).sort((left, right) => left.localeCompare(right));
  assert.deepEqual(names, [
    'team_admin',
    'team_cancel',
    'team_catalog',
    'team_get',
    'team_group_progress',
    'team_list',
    'team_manage',
    'team_member_create',
    'team_member_delete',
    'team_member_update',
    'team_mentions',
    'team_progress',
    'team_provider_create',
    'team_provider_delete',
    'team_provider_update',
    'team_review',
    'team_send_message',
    'team_start',
    'team_start_group',
    'team_wait',
  ]);

  for (const tool of tools) {
    const expected = [
      'team_admin',
      'team_manage',
      'team_mentions',
      'team_progress',
      'team_group_progress',
    ].includes(tool.name)
      ? ['app']
      : ['model'];
    assert.deepEqual(tool._meta.ui.visibility, expected);
  }
  const wait = tools.find((tool) => tool.name === 'team_wait');
  assert.ok(wait.inputSchema.properties.taskId);
  assert.ok(wait.inputSchema.properties.afterSequence);
  assert.ok(wait.inputSchema.properties.targets);

  const cardUri = tools.find((tool) => tool.name === 'team_start')._meta.ui.resourceUri;
  const { contents } = await connection.client.readResource({ uri: cardUri });
  assert.equal(contents[0].text, cardHtml);
  assert.match(contents[0].mimeType, /text\/html/u);
  const manage = tools.find((tool) => tool.name === 'team_manage');
  assert.deepEqual(manage._meta['openai/ui'].entrypoints, [{ type: 'thread' }]);
  assert.equal(manage._meta.ui.resourceUri, `ui://luming-teams/admin-${teamsVersion}.html`);
  const panel = await connection.client.readResource({ uri: manage._meta.ui.resourceUri });
  assert.equal(panel.contents[0].text, adminHtml);
  assert.match(panel.contents[0].mimeType, /text\/html/u);

  const all = await connection.invoke('team_mentions', { query: '' });
  assert.deepEqual(
    all.structuredContent.items.map((item) => item.name),
    [qa.name, member.name],
  );
  const match = await connection.invoke('team_mentions', { query: '交互' });
  assert.equal(match.structuredContent.items.length, 1);
  const item = match.structuredContent.items[0];
  assert.equal(item.type, 'resource_link');
  assert.equal(item.uri, 'luming-teams://members/' + member.id);
  const resource = await connection.client.readResource({ uri: item.uri });
  const reference = JSON.parse(resource.contents[0].text);
  assert.deepEqual(reference, {
    kind: 'team_member',
    memberId: member.id,
    name: member.name,
    description: member.description,
    enabled: true,
  });
  assert.deepEqual(
    (await connection.invoke('team_mentions', { query: '没有匹配' })).structuredContent.items,
    [],
  );
  assert.deepEqual(members.bindings(member.id), []);
  assert.deepEqual(createTeamTasks({ directory, project }).list(), []);

  members.update(member.id, member.revision, { name: '审查官' });
  const renamed = JSON.parse(
    (await connection.client.readResource({ uri: item.uri })).contents[0].text,
  );
  assert.equal(renamed.memberId, member.id);
  assert.equal(renamed.name, '审查官');
  members.update(member.id, members.get(member.id).revision, { enabled: false });
  await assert.rejects(connection.client.readResource({ uri: item.uri }));
});

test('delegates once, enforces the delivery revision and independently records Astra review', async (t) => {
  const { connection, member, members, directory, project, open } = await setupTeam(t);
  const metadata = context(project);
  const input = request(member.id, 'same-request', {
    instructions: 'fixture unique verification marker',
  });
  const started = await connection.invoke('team_start', input, metadata);
  const task = started.structuredContent;
  assert.equal(typeof task.taskId, 'string');
  assert.equal(typeof started._meta.cardToken, 'string');
  assert.equal(task.memberId, member.id);
  assert.equal(task.nextAction, 'wait');
  assertCardSummary(task);

  const duplicate = await connection.invoke('team_start', input, metadata);
  assert.equal(duplicate.structuredContent.taskId, task.taskId);
  await failTool(
    connection,
    'team_start',
    { ...input, title: 'different request details' },
    metadata,
  );
  const submitted = await waitFor(connection, task.taskId, metadata, settled);
  assert.equal(submitted.status, 'submitted');
  assert.equal(submitted.progressMessage, '等待主代理验收');
  assert.equal(submitted.nextAction, 'review');
  assert.match(submitted.delivery.content, /fixture unique verification marker/u);
  assert.deepEqual(submitted.acceptanceCriteria, input.acceptanceCriteria);
  assert.equal(typeof submitted.reviewToken, 'string');
  assert.ok(!submitted.delivery.content.includes('fixture thought'));
  assert.ok(!submitted.delivery.content.includes('unrelated reply'));
  assert.ok(!('sessionId' in submitted));
  assert.ok(!('snapshot' in submitted));
  assert.equal(members.bindings(member.id).length, 1);
  assert.equal(createTeamTasks({ directory, project }).list().length, 1);

  const progress = (
    await connection.invoke(
      'team_progress',
      {
        taskId: task.taskId,
        cardToken: started._meta.cardToken,
        afterRevision: task.revision,
      },
      metadata,
    )
  ).structuredContent;
  assert.equal(progress.revision, submitted.revision);
  assertCardSummary(progress);
  assert.equal(typeof progress.reviewToken, 'undefined');
  await failTool(connection, 'team_progress', { taskId: task.taskId }, metadata);
  await failTool(
    connection,
    'team_review',
    { taskId: task.taskId, ...verdict(submitted.revision) },
    metadata,
  );
  await failTool(
    connection,
    'team_review',
    {
      taskId: task.taskId,
      reviewToken: started._meta.cardToken,
      ...verdict(submitted.revision),
    },
    metadata,
  );
  await failTool(
    connection,
    'team_review',
    {
      taskId: task.taskId,
      reviewToken: submitted.reviewToken,
      ...verdict(1),
    },
    metadata,
  );

  const second = await open();
  await failTool(
    second,
    'team_review',
    {
      taskId: task.taskId,
      reviewToken: submitted.reviewToken,
      ...verdict(submitted.revision),
    },
    metadata,
  );
  const fresh = (await second.invoke('team_get', { taskId: task.taskId }, metadata))
    .structuredContent;
  assert.equal(fresh.revision, submitted.revision);
  const invalid = verdict(fresh.revision);
  invalid.checks.pop();
  await failTool(
    second,
    'team_review',
    {
      taskId: task.taskId,
      reviewToken: fresh.reviewToken,
      ...invalid,
    },
    metadata,
  );
  assert.deepEqual(
    createTeamTasks({ directory, project }).get(task.taskId).delivery,
    submitted.delivery,
  );
  const accepted = (
    await second.invoke(
      'team_review',
      {
        taskId: task.taskId,
        reviewToken: fresh.reviewToken,
        ...verdict(fresh.revision),
      },
      metadata,
    )
  ).structuredContent;
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.nextAction, 'stop');
  const finalProgress = (
    await connection.invoke(
      'team_progress',
      {
        taskId: task.taskId,
        cardToken: started._meta.cardToken,
        afterRevision: progress.revision,
      },
      metadata,
    )
  ).structuredContent;
  assert.equal(finalProgress.revision, accepted.revision);
  assert.equal(finalProgress.status, 'accepted');
  assert.equal(finalProgress.review.passed, input.acceptanceCriteria.length);
  assertCardSummary(finalProgress);
  const record = createTeamTasks({ directory, project }).get(task.taskId);
  assert.equal(record.status, 'accepted');
  assert.equal(record.review.summary, verdict(fresh.revision).summary);
  assert.deepEqual(record.delivery, submitted.delivery);
  await failTool(
    second,
    'team_review',
    {
      taskId: task.taskId,
      reviewToken: fresh.reviewToken,
      ...verdict(fresh.revision, 'reject'),
    },
    metadata,
  );
  const list = (await connection.invoke('team_list', {}, metadata)).structuredContent;
  assert.equal(list.items.length, 1);
  assert.ok(listContains(task, list));
  assertCardSummary(list.items[0]);
});

test('replays an original delegation after disabling its member or provider without permitting new work', async (t) => {
  const { connection, open, member, members, project, directory } = await setupTeam(t);
  const metadata = context(project);
  const input = request(member.id, 'lost-start-response');
  const started = await connection.invoke('team_start', input, metadata);
  assert.equal(started.structuredContent.memberName, member.name);
  assert.equal(started.structuredContent.avatar, member.avatar);
  assert.equal(started.structuredContent.dispatched, false);
  const { taskId } = started.structuredContent;
  const submitted = await waitFor(connection, taskId, metadata, settled);
  assert.equal(submitted.status, 'submitted');

  const disabled = members.update(member.id, member.revision, { enabled: false });
  const reconnected = await open();
  const repeated = await reconnected.invoke('team_start', input, metadata);
  assert.equal(repeated.structuredContent.taskId, taskId);
  assert.equal(repeated.structuredContent.memberName, member.name);
  assert.equal(repeated.structuredContent.avatar, member.avatar);
  assert.equal(repeated.structuredContent.dispatched, true);
  assert.equal(repeated.structuredContent.revision, submitted.revision);
  assert.equal(typeof repeated._meta.cardToken, 'string');
  assert.equal(repeated.structuredContent.nextAction, 'get');
  const conflict = await failTool(
    connection,
    'team_start',
    { ...input, title: 'different' },
    metadata,
  );
  assert.match(conflict.content[0].text, /请求标识已用于不同的委派/u);
  await failTool(
    connection,
    'team_start',
    { ...input, requestId: 'new-for-disabled-member' },
    metadata,
  );

  members.update(disabled.id, disabled.revision, { enabled: true });
  const { provider } = createTeamConfiguration(directory);
  provider.update(defaultProviderId, provider.get(defaultProviderId).revision, { enabled: false });
  const repeatedWithDisabledProvider = await connection.invoke('team_start', input, metadata);
  assert.equal(repeatedWithDisabledProvider.structuredContent.taskId, taskId);
  assert.equal(repeatedWithDisabledProvider.structuredContent.revision, submitted.revision);
  await failTool(
    connection,
    'team_start',
    { ...input, requestId: 'new-for-disabled-provider' },
    metadata,
  );
  const tasks = createTeamTasks({ directory, project });
  assert.deepEqual(
    tasks.list().map((task) => task.id),
    [taskId],
  );
  assert.equal(members.bindings(member.id).length, 1);
});

test('replaying a queued delegation keeps its member name after deactivation', async (t) => {
  const { connection, open, member, members, project } = await setupTeam(t);
  const metadata = context(project);
  const active = (
    await connection.invoke(
      'team_start',
      request(member.id, 'block-member', { instructions: '[[cancel-me]]' }),
      metadata,
    )
  ).structuredContent;
  await waitFor(connection, active.taskId, metadata, (task) => task.phase === 'tool_call');
  const input = request(member.id, 'queued-before-deactivation');
  const queued = (await connection.invoke('team_start', input, metadata)).structuredContent;
  assert.equal(queued.status, 'queued');
  members.update(member.id, member.revision, { enabled: false });
  const reconnected = await open();
  const replayed = (await reconnected.invoke('team_start', input, metadata)).structuredContent;
  assert.equal(replayed.taskId, queued.taskId);
  assert.equal(replayed.status, 'queued');
  assert.equal(replayed.memberName, member.name);

  await connection.invoke('team_cancel', { taskId: queued.taskId }, metadata);
  await connection.invoke('team_cancel', { taskId: active.taskId }, metadata);
  assert.equal((await waitFor(connection, active.taskId, metadata, settled)).status, 'cancelled');
});

test('isolates project operations and confirmation tokens, while the same project can retrieve the delivery', async (t) => {
  const { connection, member, project, other } = await setupTeam(t);
  const originalContext = context(project);
  const foreignContext = context(other, 'thread-2');
  const sameProjectNewThread = context(project, 'thread-3');
  const input = request(member.id, 'request-key');
  const started = await connection.invoke('team_start', input, originalContext);
  const { taskId } = started.structuredContent;
  const submitted = await waitFor(connection, taskId, originalContext, settled);
  assert.equal(submitted.status, 'submitted');
  for (const name of ['team_get', 'team_wait', 'team_cancel']) {
    await failTool(connection, name, { taskId }, foreignContext);
  }
  await failTool(
    connection,
    'team_progress',
    { taskId, cardToken: started._meta.cardToken },
    foreignContext,
  );
  const review = { taskId, reviewToken: submitted.reviewToken, ...verdict(submitted.revision) };
  await failTool(connection, 'team_review', review, foreignContext);
  await failTool(connection, 'team_review', review, sameProjectNewThread);
  const otherTasks = (await connection.invoke('team_list', {}, foreignContext)).structuredContent;
  assert.ok(!listContains(submitted, otherTasks));
  const foreign = (await connection.invoke('team_start', input, foreignContext)).structuredContent;
  assert.notEqual(foreign.taskId, taskId);
  assert.equal(
    (await waitFor(connection, foreign.taskId, foreignContext, settled)).status,
    'submitted',
  );
  const refreshed = (await connection.invoke('team_get', { taskId }, sameProjectNewThread))
    .structuredContent;
  assert.equal(refreshed.taskId, taskId);
  const accepted = await connection.invoke(
    'team_review',
    {
      taskId,
      reviewToken: refreshed.reviewToken,
      ...verdict(refreshed.revision),
    },
    sameProjectNewThread,
  );
  assert.equal(accepted.structuredContent.status, 'accepted');
});

test('requires verifiable project context and rejects a path override in the task arguments', async (t) => {
  const { connection, member, project, directory } = await setupTeam(t);
  const input = request(member.id, 'unscoped');
  await failTool(connection, 'team_start', input, {});
  await failTool(connection, 'team_start', input, {
    threadId: 'bad',
    'codex/sandbox-state': { sandboxCwd: 'https://example.com/' },
  });
  await failTool(connection, 'team_start', { ...input, project: directory }, context(project));
  assert.deepEqual(createTeamTasks({ directory, project }).list(), []);
});

test('cancels via the task lifecycle and supports an explicit retry and rework without rewriting history', async (t) => {
  const { connection, member, project, directory, members } = await setupTeam(t);
  const metadata = context(project);
  const input = request(member.id, 'cancel-me', { instructions: '[[cancel-me]]' });
  const started = (await connection.invoke('team_start', input, metadata)).structuredContent;
  await waitFor(connection, started.taskId, metadata, (task) => task.phase === 'tool_call');
  await connection.invoke('team_cancel', { taskId: started.taskId }, metadata);
  const cancelled = await waitFor(connection, started.taskId, metadata, settled);
  assert.equal(cancelled.status, 'cancelled');
  await failTool(
    connection,
    'team_review',
    {
      taskId: cancelled.taskId,
      reviewToken: 'invalid',
      ...verdict(cancelled.revision),
    },
    metadata,
  );

  const retry = (
    await connection.invoke(
      'team_start',
      request(member.id, 'retry', {
        relation: 'retry',
        previousTaskId: cancelled.taskId,
      }),
      metadata,
    )
  ).structuredContent;
  const submitted = await waitFor(connection, retry.taskId, metadata, settled);
  assert.equal(submitted.status, 'submitted');
  const rejected = (
    await connection.invoke(
      'team_review',
      {
        taskId: retry.taskId,
        reviewToken: submitted.reviewToken,
        ...verdict(submitted.revision, 'reject'),
      },
      metadata,
    )
  ).structuredContent;
  assert.equal(rejected.status, 'rejected');
  const rework = (
    await connection.invoke(
      'team_start',
      request(member.id, 'rework', {
        relation: 'rework',
        previousTaskId: rejected.taskId,
      }),
      metadata,
    )
  ).structuredContent;
  const revised = await waitFor(connection, rework.taskId, metadata, settled);
  assert.equal(revised.status, 'submitted');
  const core = createTeamTasks({ directory, project });
  assert.equal(core.get(cancelled.taskId).status, 'cancelled');
  assert.equal(core.get(rejected.taskId).status, 'rejected');
  assert.equal(core.get(revised.taskId).sessionId, core.get(retry.taskId).sessionId);
  assert.equal(members.bindings(member.id).length, 1);
});
