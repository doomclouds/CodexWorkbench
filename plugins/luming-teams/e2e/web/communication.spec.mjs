import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { request } from '../../tests/support/task.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

test('成员提问到主代理答复、成员确认和交付均真实同步到任务卡片与详情', async ({
  context,
  page,
}, info) => {
  const admin = await setupAdmin(context);
  try {
    const { provider, members } = admin.configuration;
    const initial = provider.list()[0];
    provider.update(initial.id, initial.revision, {
      settings: {
        ...initial.settings,
        entryPath: fileURLToPath(
          new URL('../../tests/fixtures/communication-agent.mjs', import.meta.url),
        ),
        promptTimeoutMs: 60000,
      },
    });
    const member = members.create(memberInput('任务通信核验员'));
    const title = '核对成员与主代理的真实双向通信';
    const threadId = 'communication-thread';
    const model = await admin.model(admin.project, threadId);
    const { connection, metadata } = model;
    const started = await connection.invoke(
      'team_start',
      request(member.id, 'communication-e2e', { title }),
      metadata,
    );
    const { taskId } = started.structuredContent;
    const card = await admin.openCard(model, started);
    await card.page.setViewportSize({ width: 460, height: 700 });

    const messages = [];
    let question;
    let afterSequence = 0;
    const deadline = Date.now() + 15000;
    while (!question && Date.now() < deadline) {
      const update = (
        await connection.invoke('team_wait', { taskId, afterSequence, timeoutMs: 1000 }, metadata)
      ).structuredContent;
      messages.push(...update.messages);
      question = update.messages.find(({ kind }) => kind === 'question');
      afterSequence = update.nextSequence;
      if (question) {
        expect(update.nextAction).toBe('respond');
      }
    }
    expect(question?.text).toBe('请提供本次验收随机值');
    const firstReport = messages.find(({ kind }) => kind === 'report');
    expect(firstReport?.text).toBe('已完成初步核查');
    expect(firstReport.stage).toBe('核查');

    const cardFrame = card.frame;
    const cardStatus = cardFrame.locator('.status');
    const summary = cardFrame.locator('.details > summary[aria-label="任务详情"]');
    const cardHistory = cardFrame.locator('.message-history');
    await expect(cardStatus).toHaveText('等主代理回复');
    await expect(cardFrame.locator('.message-preview')).toContainText(question.text);
    await capture(card, info, '01-单人任务卡显示成员提问');
    await summary.press('Enter');
    await expect(summary).toBeFocused();
    await expect(cardHistory).toContainText(firstReport.text);

    await page.setViewportSize({ width: 1240, height: 900 });
    const panel = await admin.open(page, { threadId });
    const { frame } = panel;
    await frame.getByRole('tab', { name: '任务', exact: true }).click();
    await frame.locator('.admin-directory-target').filter({ hasText: title }).click();
    await frame.locator('.admin-batch-task-row').filter({ hasText: title }).click();
    const detail = frame.getByRole('article');
    const detailTitle = detail.locator('.admin-task-title');
    const progress = detail.getByRole('tabpanel', { name: '任务进展' });
    const history = progress.getByRole('list', { name: '任务进展' });
    const row = (text) => history.getByRole('listitem').filter({ hasText: text });
    await expect(detailTitle).toContainText('等主代理回复');
    await expect(row(question.text)).toContainText('等主代理回复');
    await expect(row(firstReport.text)).toContainText(member.name);
    await capture(panel, info, '02-任务详情同步真实提问和汇报');

    const answerText = '验收-' + randomUUID();
    const recorded = (
      await connection.invoke(
        'team_send_message',
        {
          taskId,
          requestId: randomUUID(),
          kind: 'answer',
          text: answerText,
          replyTo: question.sequence,
        },
        metadata,
      )
    ).structuredContent.message;
    expect(recorded.status).toBe('queued');

    const submitted = await waitFor(connection, taskId, metadata, settled);
    expect(submitted.status).toBe('submitted');
    expect(submitted.delivery.content).toContain(answerText);
    const completion = (await connection.invoke('team_get', { taskId }, metadata))
      .structuredContent;
    expect(completion.messages.find(({ sequence }) => sequence === question.sequence).status).toBe(
      'replied',
    );
    expect(completion.messages.find(({ sequence }) => sequence === recorded.sequence).status).toBe(
      'acknowledged',
    );
    expect(completion.messages.filter(({ kind }) => kind === 'report')).toHaveLength(2);
    const secondReport = completion.messages.find(
      (message) => message.kind === 'report' && message.stage === '核验',
    );
    expect(secondReport?.text).toBe('已核对主代理回复');

    await expect(cardStatus).toHaveText('待验收');
    await expect(cardHistory).toContainText(answerText);
    await expect(cardHistory).toContainText('成员已确认');
    await expect(cardFrame.locator('.message-preview')).toContainText(secondReport.text);
    await expect(cardHistory).not.toContainText(secondReport.text);
    await expect(summary).toBeFocused();
    await assertFits(card);
    await capture(card, info, '03-同一任务卡更新为待验收且保留确认记录');

    await expect(detailTitle).toContainText('待验收');
    await expect(row(question.text)).toContainText('已回复');
    await expect(row(answerText)).toContainText('成员已确认');
    await expect(row(secondReport.text)).toContainText(member.name);
    await capture(panel, info, '04-任务详情同步回复确认和第二次进展');
    await detail.getByRole('tab', { name: '成员交付' }).click();
    await expect(detail.getByRole('tabpanel', { name: '成员交付' })).toContainText(answerText);
    await capture(panel, info, '05-最终交付与主代理随机值一致');
  } finally {
    await admin.close(info);
  }
});
