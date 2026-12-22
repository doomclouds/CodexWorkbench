import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import { memberInput } from '../../support/member.mjs';
import { context, failTool, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

async function setupCommunicationTeam(t) {
  const team = await setupTeam(t);
  const { provider } = team;
  const settings = provider.get(defaultProviderId);
  provider.update(settings.id, settings.revision, {
    settings: {
      ...settings.settings,
      entryPath: fileURLToPath(new URL('../../fixtures/communication-agent.mjs', import.meta.url)),
      promptTimeoutMs: 30000,
    },
  });

  return team;
}

test('waits for individual member messages across a group and replies through the original thread', async (t) => {
  const { connection, member, members, project, other, open } = await setupCommunicationTeam(t);
  const metadata = context(project);
  const second = members.create(memberInput('独立核验员'));
  const started = (
    await connection.invoke(
      'team_start_group',
      {
        title: '双向任务通信',
        tasks: [
          request(member.id, 'first-communication'),
          request(second.id, 'second-communication'),
        ],
      },
      metadata,
    )
  ).structuredContent;
  const targets = started.tasks.map(({ taskId }) => ({ taskId, afterSequence: 0 }));
  const messages = new Map(targets.map(({ taskId }) => [taskId, []]));
  const questions = new Map();
  const answers = new Map();
  const fresh = await open();

  const deadline = Date.now() + 20000;
  while (questions.size !== targets.length && Date.now() < deadline) {
    const updates = (await connection.invoke('team_wait', { targets, timeoutMs: 1000 }, metadata))
      .structuredContent.tasks;
    assert.deepEqual(
      updates.map((task) => task.taskId),
      targets.map((target) => target.taskId),
    );

    for (const [index, update] of updates.entries()) {
      assert.equal(update.reviewToken, undefined);
      assert.equal(update.delivery, undefined);
      assert.ok(update.nextSequence >= targets[index].afterSequence);
      assert.ok(
        update.messages.every((message) => message.sequence > targets[index].afterSequence),
      );
      messages.get(update.taskId).push(...update.messages);
      const question = update.messages.find(
        (message) => message.sender === 'member' && message.kind === 'question',
      );

      if (question) {
        assert.equal(update.nextAction, 'respond');
        questions.set(update.taskId, question);
      }
      targets[index].afterSequence = update.nextSequence;
    }
  }
  assert.equal(questions.size, targets.length);
  for (const { taskId } of targets) {
    const question = questions.get(taskId);
    assert.match(question.text, /验收随机值/u);
    assert.ok(
      messages.get(taskId).some((message) => message.kind === 'report' && message.stage === '核查'),
    );
    const answer = {
      taskId,
      requestId: randomUUID(),
      kind: 'answer',
      text: randomUUID(),
      replyTo: question.sequence,
    };
    answers.set(taskId, answer);
    await failTool(connection, 'team_send_message', answer, context(other));
    await failTool(connection, 'team_send_message', answer, context(project, 'other-thread'));
    await failTool(connection, 'team_send_message', { ...answer, replyTo: undefined }, metadata);
    await failTool(
      connection,
      'team_send_message',
      { ...answer, stage: 'not a member report' },
      metadata,
    );
    const decision = (
      await fresh.invoke(
        'team_send_message',
        {
          taskId,
          requestId: randomUUID(),
          kind: 'decision',
          text: '等待用户提供验收随机值',
          replyTo: question.sequence,
        },
        metadata,
      )
    ).structuredContent.message;
    assert.equal(decision.recipient, 'leader');
    assert.equal(decision.status, 'acknowledged');
    const recorded = (await fresh.invoke('team_send_message', answer, metadata)).structuredContent
      .message;
    assert.equal(recorded.recipient, 'member');
    assert.equal(recorded.status, 'queued');
    const duplicate = (await connection.invoke('team_send_message', answer, metadata))
      .structuredContent.message;
    assert.equal(duplicate.sequence, recorded.sequence);
    await failTool(connection, 'team_send_message', { ...answer, text: 'conflict' }, metadata);
  }

  const submissions = new Map();
  for (const target of targets) {
    const { taskId, afterSequence } = target;
    const deadline = Date.now() + 10000;
    let cursor = afterSequence;
    let submitted;
    while (Date.now() < deadline) {
      const task = (
        await connection.invoke(
          'team_wait',
          { taskId, afterSequence: cursor, timeoutMs: 1000 },
          metadata,
        )
      ).structuredContent;

      for (const message of task.messages) {
        assert.ok(message.sequence > cursor);
        messages.get(taskId).push(message);
      }
      cursor = task.nextSequence;
      if (settled(task)) {
        submitted = task;
        break;
      }
    }
    assert.equal(submitted?.status, 'submitted');
    assert.equal(submitted.nextAction, 'review');
    assert.equal(typeof submitted.reviewToken, 'string');
    target.afterSequence = cursor;
    submissions.set(taskId, submitted);
    const answer = answers.get(taskId);
    assert.ok(submitted.delivery.content.includes(answer.text));
    assert.ok(
      messages.get(taskId).some((message) => message.kind === 'report' && message.stage === '核验'),
    );
    const history = [];
    let after = 0;
    for (;;) {
      const page = (
        await connection.invoke('team_get', { taskId, afterSequence: after, limit: 1 }, metadata)
      ).structuredContent;
      assert.equal(page.messages.length, 1);
      const [message] = page.messages;
      assert.ok(message.sequence > after);
      history.push(message);
      after = page.nextSequence;
      if (!page.hasMore) {
        break;
      }
    }
    assert.equal(history.filter((item) => item.kind === 'report').length, 2);
    assert.equal(history.find((item) => item.kind === 'question').status, 'replied');
    assert.equal(history.find((item) => item.kind === 'decision').status, 'replied');
    assert.equal(history.find((item) => item.kind === 'answer').status, 'acknowledged');
    assert.doesNotMatch(
      JSON.stringify(history),
      /reviewToken|sessionId|providerId|snapshot|requestId/u,
    );
    await failTool(
      connection,
      'team_send_message',
      { ...answer, requestId: randomUUID() },
      metadata,
    );
  }
  const completed = (await connection.invoke('team_wait', { targets }, metadata)).structuredContent
    .tasks;

  for (const task of completed) {
    const { taskId, reviewToken, revision } = task;
    assert.deepEqual(task.messages, []);
    assert.equal(reviewToken, submissions.get(taskId).reviewToken);
    assert.equal(revision, submissions.get(taskId).revision);
    const review = { taskId, reviewToken, ...verdict(revision) };
    await failTool(fresh, 'team_review', review, metadata);
    const accepted = (await connection.invoke('team_review', review, metadata)).structuredContent;
    assert.equal(accepted.status, 'accepted');
  }
  await failTool(connection, 'team_wait', { targets: [targets[0], targets[0]] }, metadata);
  await failTool(connection, 'team_wait', { taskId: targets[0].taskId, targets }, metadata);
});

test('cancellation ends a pending member question and a queued task cannot accept new messages', async (t) => {
  const { connection, member, project } = await setupCommunicationTeam(t);
  const metadata = context(project);
  const { taskId } = (
    await connection.invoke('team_start', request(member.id, 'waiting-question'), metadata)
  ).structuredContent;
  let question;
  let cursor = 0;
  const deadline = Date.now() + 15000;
  while (!question && Date.now() < deadline) {
    const task = (
      await connection.invoke(
        'team_wait',
        { taskId, afterSequence: cursor, timeoutMs: 1000 },
        metadata,
      )
    ).structuredContent;
    assert.ok(!settled(task), JSON.stringify(task));
    assert.equal(task.reviewToken, undefined);
    question = task.messages.find((message) => message.kind === 'question');
    cursor = task.nextSequence;
  }
  assert.ok(question);
  const queued = (
    await connection.invoke('team_start', request(member.id, 'queued-communication'), metadata)
  ).structuredContent;
  assert.equal(queued.status, 'queued');
  await failTool(
    connection,
    'team_send_message',
    {
      taskId: queued.taskId,
      requestId: 'not-running',
      kind: 'information',
      text: '尚未运行',
    },
    metadata,
  );
  await connection.invoke('team_cancel', { taskId: queued.taskId }, metadata);
  await connection.invoke('team_cancel', { taskId }, metadata);
  assert.equal((await waitFor(connection, taskId, metadata, settled)).status, 'cancelled');
  const cancelled = (await connection.invoke('team_get', { taskId }, metadata)).structuredContent;
  assert.equal(
    cancelled.messages.find((message) => message.sequence === question.sequence).status,
    'cancelled',
  );
  assert.equal(cancelled.nextAction, 'stop');
  assert.equal(cancelled.reviewToken, undefined);
  await failTool(
    connection,
    'team_send_message',
    {
      taskId,
      requestId: 'after-cancel',
      kind: 'answer',
      replyTo: question.sequence,
      text: '任务已取消',
    },
    metadata,
  );
  assert.equal((await waitFor(connection, queued.taskId, metadata, settled)).status, 'cancelled');
});

test('rejects messages for a running task without a communication-capable provider', async (t) => {
  const { connection, members, provider, project } = await setupTeam(t);
  const plain = provider.create({
    name: '仅 ACP',
    kind: 'acp',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [
        fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url)),
        'task-controls',
      ],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const member = members.create(memberInput('仅 ACP 成员', { providerId: plain.id }));
  const metadata = context(project);
  const { taskId } = (
    await connection.invoke(
      'team_start',
      request(member.id, 'plain-acp', {
        instructions: '[[cancel-me]]',
      }),
      metadata,
    )
  ).structuredContent;
  await waitFor(connection, taskId, metadata, (task) => task.phase === 'tool_call');
  const result = await failTool(
    connection,
    'team_send_message',
    {
      taskId,
      requestId: 'message-unsupported',
      kind: 'information',
      text: '无法送达的消息',
    },
    metadata,
  );
  assert.match(result.content[0].text, /不支持任务通信/u);
  const detail = (await connection.invoke('team_get', { taskId, afterSequence: 0 }, metadata))
    .structuredContent;
  assert.deepEqual(detail.messages, []);
  assert.equal(detail.nextSequence, 0);
  assert.equal(detail.hasMore, false);
  await connection.invoke('team_cancel', { taskId }, metadata);
  assert.equal((await waitFor(connection, taskId, metadata, settled)).status, 'cancelled');
});
