import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bindProject } from '../../src/storage/projects.ts';
import { createTaskStore } from '../../src/storage/tasks/store.ts';
import { memberInput } from '../../tests/support/member.mjs';
import { request } from '../../tests/support/task.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

test('任务进展按时间合并汇报、问答与原事件，并随任务刷新保留筛选和焦点', async ({
  context,
  page,
}, info) => {
  test.setTimeout(60_000);
  const admin = await setupAdmin(context);
  try {
    const { provider, members } = admin.configuration;
    const entryPath = join(admin.directory, 'progress-agent.mjs');
    writeFileSync(
      entryPath,
      "process.env.LUMING_ACP_FIXTURE_TIMEOUT_MS = '90000';\n" +
        "process.env.LUMING_ACP_FIXTURE_HTTP_MCP = '1';\nawait import(" +
        JSON.stringify(pathToFileURL(admin.fixtureFile).href) +
        ');\n',
    );
    const initial = provider.list()[0];
    provider.update(initial.id, initial.revision, {
      settings: { ...initial.settings, entryPath, promptTimeoutMs: 60000 },
    });
    const first = members.create(memberInput('质量审查员'));
    const second = members.create(memberInput('测试分析师'));
    const { connection, metadata } = await admin.model();
    const started = await connection.invoke(
      'team_start_group',
      {
        title: '鹿鸣团队可靠性审查',
        tasks: [
          request(first.id, 'progress-first', {
            title: '审查并发与异常恢复',
            instructions: '[[cancel-me]]',
          }),
          request(second.id, 'progress-second', {
            title: '核对测试覆盖缺口',
            instructions: '[[cancel-me]]',
          }),
        ],
      },
      metadata,
    );
    const [firstId, secondId] = started.structuredContent.tasks.map(({ taskId }) => taskId);
    const store = createTaskStore(admin.directory, bindProject(admin.project).id);
    for (const id of [firstId, secondId]) {
      await expect.poll(() => store.get(id).dispatchStartedAt).not.toBeNull();
      await expect.poll(() => store.get(id).snapshot?.communication).toBe(true);
      await expect
        .poll(() => store.events(id, 0).some((event) => event.kind === 'tool_started'))
        .toBe(true);
    }

    const firstReport = '交付先到时，后续取消请求没有覆盖已保存的结果。';
    const question = '是否也要核对断线重连后的重复派发？';
    const answer = '要。请复用原请求，并核对实际执行次数。';
    const secondReport = '复用同一请求重试 3 次，只查到 1 条任务记录。';
    const latestReport = '正在核对实际执行次数，下一步模拟交付回执丢失。';
    const otherReport = '列出 3 个缺少回归测试的场景。';
    store.sendMessage(firstId, 'member', {
      requestId: 'report-1',
      kind: 'report',
      text: firstReport,
    });
    const ask = store.sendMessage(firstId, 'member', {
      requestId: 'question-1',
      kind: 'question',
      text: question,
    });
    store.sendMessage(secondId, 'member', {
      requestId: 'other-report',
      kind: 'report',
      text: otherReport,
    });

    await page.setViewportSize({ width: 1577, height: 997 });
    const host = await admin.open(page, { theme: 'dark' });
    const { frame } = host;
    await frame.getByRole('tab', { name: '任务', exact: true }).click();
    await frame
      .locator('.admin-directory-target')
      .filter({ hasText: '鹿鸣团队可靠性审查' })
      .click();
    await frame.locator('.admin-batch-task-row').filter({ hasText: '审查并发与异常恢复' }).click();
    const detail = frame.getByRole('article');
    const title = detail.locator('.admin-task-title');
    const panel = detail.getByRole('tabpanel', { name: '任务进展' });
    const list = panel.getByRole('list', { name: '任务进展' });
    const rows = list.getByRole('listitem');
    const row = (text) => rows.filter({ hasText: text });
    const tool = panel.getByRole('checkbox', { name: '显示工具活动' });
    const filter = (name) => panel.getByRole('button', { name, exact: true });
    await expect(row(question)).toContainText('等主代理回复');
    await expect(title).toContainText('等主代理回复');
    await expect(row(firstReport)).toContainText(first.name);
    await expect(tool).not.toBeChecked();
    await expect(list.locator('[data-kind="tool_started"]')).toHaveCount(0);
    await expect(list.locator('[data-category="event"]').first()).toBeVisible();
    await expect(panel).not.toContainText(otherReport);

    const reply = store.sendMessage(firstId, 'leader', {
      requestId: 'answer-1',
      kind: 'answer',
      replyTo: ask.sequence,
      text: answer,
    });
    await expect(row(answer)).toContainText('待投递');
    await expect(title).toContainText('回复待投递');
    await expect(row(answer)).toContainText('主代理');
    await expect(row(question)).toContainText('已回复');
    await filter('问答').click();
    await expect(rows).toHaveCount(2);
    await expect(row(firstReport)).toHaveCount(0);
    await expect(filter('问答')).toBeFocused();
    store.exchangeMessages(firstId, []);
    await expect(row(answer)).toContainText('已取回待确认');
    await expect(title).toContainText('回复待成员确认');
    await expect(filter('问答')).toBeFocused();
    store.exchangeMessages(firstId, [reply.sequence]);
    await expect(row(answer)).toContainText('成员已确认');
    await expect(title).toContainText('执行中');

    store.sendMessage(firstId, 'member', {
      requestId: 'report-2',
      kind: 'report',
      text: secondReport,
    });
    store.sendMessage(firstId, 'member', {
      requestId: 'report-3',
      kind: 'report',
      text: latestReport,
    });
    await filter('汇报').click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(latestReport);
    await expect(rows.nth(1)).toContainText(secondReport);
    await expect(rows.nth(2)).toContainText(firstReport);
    await tool.check();
    await expect(list.locator('[data-kind="tool_started"]')).toHaveCount(1);
    await tool.uncheck();
    await filter('全部').click();
    await expect(rows.nth(0)).toContainText(latestReport);
    await expect(rows.nth(1)).toContainText(secondReport);
    await expect(rows.nth(2)).toContainText(answer);
    await expect(rows.nth(3)).toContainText(question);
    await expect(rows.nth(4)).toContainText(firstReport);
    const times = await list
      .locator('time')
      .evaluateAll((nodes) => nodes.map((node) => node.dateTime));
    expect(times).toEqual([...times].sort((left, right) => right.localeCompare(left)));
    await assertFits(host);
    await capture(host, info, '暗色任务进展与消息记录');

    const call = host.connection.call;
    let unavailable = 'detail';
    host.connection.call = async (name, args, meta) => {
      if (args.command.action === unavailable) {
        return { isError: true, content: [{ type: 'text', text: 'fixture offline' }] };
      }

      return call(name, args, meta);
    };
    await filter('问答').click();
    store.sendMessage(firstId, 'member', {
      requestId: 'report-offline',
      kind: 'report',
      text: '连接恢复后可读取的新汇报。',
    });
    await expect(detail.getByRole('tabpanel', { name: '任务进展' })).toBeVisible();
    await expect(frame.getByRole('alert').filter({ hasText: '任务详情同步失败' })).toBeVisible();
    await expect(title).toContainText('状态暂不可用');
    await expect(row(answer)).toContainText('成员已确认');
    await expect(filter('问答')).toBeFocused();
    unavailable = undefined;
    await expect(frame.getByRole('alert').filter({ hasText: '任务详情同步失败' })).toHaveCount(0);
    await expect(title).toContainText('执行中');
    await expect(filter('问答')).toBeFocused();
    await expect(filter('问答')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(2);

    unavailable = 'catalog';
    await expect(frame.getByRole('alert').filter({ hasText: '任务同步失败' })).toBeVisible();
    await expect(title).toContainText('状态暂不可用');
    await expect(filter('问答')).toBeFocused();
    await expect(row(answer)).toBeVisible();
    unavailable = undefined;
    await expect(frame.getByRole('alert').filter({ hasText: '任务同步失败' })).toHaveCount(0);
    await expect(title).toContainText('执行中');
    await expect(filter('问答')).toBeFocused();

    await page.setViewportSize({ width: 390, height: 760 });
    await page.evaluate(() => window.teamsHost.theme('light'));
    await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(filter('问答')).toBeFocused();
    await assertFits(host);
    await capture(host, info, '窄窗问答筛选和投递回执');

    await frame.getByRole('button', { name: '下一项任务' }).click();
    await expect(detail.getByRole('heading', { name: '核对测试覆盖缺口' })).toBeVisible();
    await expect(row(otherReport)).toContainText(second.name);
    await expect(panel).not.toContainText(answer);
    await expect(filter('全部')).toHaveAttribute('aria-pressed', 'true');
    await frame.getByRole('button', { name: '上一项任务' }).click();
    await expect(detail.getByRole('heading', { name: '审查并发与异常恢复' })).toBeVisible();
    await filter('问答').click();
    await expect(row(answer)).toContainText('成员已确认');

    const decisionQuestion = store.sendMessage(firstId, 'member', {
      requestId: 'question-2',
      kind: 'question',
      text: '是否允许在测试环境断开连接？',
    });
    store.sendMessage(firstId, 'leader', {
      requestId: 'decision',
      kind: 'decision',
      replyTo: decisionQuestion.sequence,
      text: '请在当前对话答复。',
    });
    await expect(title).toContainText('等你确认');
    await expect(row('请在当前对话答复。')).toContainText('等你确认');

    store.sendMessage(firstId, 'leader', {
      requestId: 'unconfirmed',
      kind: 'information',
      text: '未获确认的资料',
    });
    store.exchangeMessages(firstId, []);
    store.sendMessage(firstId, 'leader', {
      requestId: 'undelivered',
      kind: 'instruction',
      text: '尚未投递的要求',
    });
    await connection.invoke('team_cancel', { taskId: firstId }, metadata);
    await waitFor(connection, firstId, metadata, settled);
    await expect(row('未获确认的资料')).toContainText('投递状态未知');
    await expect(row('尚未投递的要求')).toContainText('已取消 · 未投递');
    await capture(host, info, '任务取消后如实保留未投递和未知回执');
  } finally {
    await admin.close(info);
  }
});
