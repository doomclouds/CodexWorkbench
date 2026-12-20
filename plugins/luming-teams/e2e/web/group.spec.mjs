import { test, expect } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

test('重开历史四人卡片恢复验收结果，跨对话失联不显示排队快照', async ({ context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const first = await admin.model();
    const tasks = ['代码调查员', '质量审查员', '测试分析师', '方案质疑者'].map((name, i) => {
      const member = admin.configuration.members.create(memberInput(name));
      return request(member.id, 'reopen-' + i, {
        title: ['任务目录', '写入权限', '模型目录', '聚合卡片'][i],
      });
    });
    const started = await first.connection.invoke(
      'team_start_group',
      { title: '四人回归审查', tasks },
      first.metadata,
    );

    for (const { taskId, status } of started.structuredContent.tasks) {
      expect(status).toBe('queued');
      const done = await waitFor(first.connection, taskId, first.metadata, settled);
      await first.connection.invoke(
        'team_review',
        {
          taskId,
          reviewToken: done.reviewToken,
          ...verdict(done.revision),
        },
        first.metadata,
      );
    }
    const replay = { ...started };
    delete replay._meta;
    const foreign = await admin.openCard(await admin.model(admin.project, 'other-thread'), replay);
    await foreign.page.setViewportSize({ width: 736, height: 720 });
    await expect(foreign.frame.locator('.group-count')).toContainText('状态暂不可用');
    await expect(foreign.frame.locator('.group-card')).not.toContainText(/排队中|已通过/u);
    await capture(foreign, info, '无法核实原对话时不显示旧进度');
    await foreign.page.close();
    for (const snapshot of [started, replay]) {
      const host = await admin.openCard(await admin.model(), snapshot);
      await host.page.setViewportSize({ width: 736, height: 720 });
      await host.page.evaluate(() => window.teamsHost.theme('dark'));
      await expect(host.frame.locator('.group-count')).toHaveText('4 位成员 · 4 人通过');
      await expect(host.frame.locator('.group-status')).toHaveText(Array(4).fill('已通过'));
      await host.frame.locator('summary').first().click();
      await expect(host.frame.getByText('执行时间线').first()).toBeVisible();
      await capture(
        host,
        info,
        snapshot === started ? '重连后恢复四项通过和时间线' : '无原连接凭据时恢复四项通过',
      );
      await host.page.waitForTimeout(3250);
      expect(host.operations.map((op) => op.name)).toEqual(['team_group_progress']);
      await host.page.close();
    }
  } finally {
    await admin.close(info);
  }
});

async function expectFocusClearance(summary) {
  await expect(summary).toBeFocused();
  const geometry = await summary.evaluate((element) => {
    const style = getComputedStyle(element);
    const model = element.nextElementSibling.querySelector('.model');
    const outerRing = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    return {
      focusVisible: element.matches(':focus-visible'),
      clearance:
        model.getBoundingClientRect().top - element.getBoundingClientRect().bottom - outerRing,
    };
  });
  expect(geometry.focusVisible).toBe(true);
  expect(geometry.clearance).toBeGreaterThan(0);
}

test('同轮四位成员共用卡片，逐人展开、跟踪执行时间线和独立验收', async ({ context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const { members, provider } = admin.configuration;
    const current = provider.get('deepseek-harness');
    provider.update(current.id, current.revision, {
      settings: { ...current.settings, promptTimeoutMs: 30000 },
    });
    const roles = [
      ['代码调查员', 'owl', '追踪任务生命周期', '[[activity]]'],
      ['质量审查员', 'fox', '审查并发与异常恢复', '[[race]]'],
      ['测试分析师', 'rabbit', '核对测试覆盖缺口', '[[tool]]'],
      ['方案质疑者', 'frog', '检验架构与简化方案', '[[cancel-me]]'],
    ];
    const model = await admin.model();
    const { connection, metadata } = model;
    const tasks = roles.map(([name, avatar, title, instructions], i) => {
      const member = members.create(memberInput(name, { avatar, reasoningEffort: 'high' }));
      return request(member.id, 'group-' + i, { title, instructions });
    });
    const result = await connection.invoke(
      'team_start_group',
      { title: '鹿鸣团队可靠性审查', tasks },
      metadata,
    );
    const ids = result.structuredContent.tasks.map((item) => item.taskId);
    const host = await admin.openCard(model, result);
    const { frame, page } = host;
    await page.setViewportSize({ width: 760, height: 800 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => window.teamsHost.theme('dark'));
    const group = frame.locator('.group-card');
    const rows = group.locator('.group-member');
    const state = (i) => rows.nth(i).locator('.group-status');
    const first = await waitFor(connection, ids[0], metadata, settled);
    async function approve(delivery) {
      return connection.invoke(
        'team_review',
        {
          taskId: delivery.taskId,
          reviewToken: delivery.reviewToken,
          ...verdict(delivery.revision),
          summary: '**已复核** `execution.ts`',
        },
        metadata,
      );
    }
    await approve(first);
    await expect(rows).toHaveCount(4);
    for (const [i, role] of roles.entries()) {
      await expect(rows.nth(i).locator('summary')).toContainText(role[0]);
      await expect(rows.nth(i).locator('summary')).toContainText(role[2]);
      await expect(state(i)).toHaveAttribute(
        'data-status',
        ['accepted', 'running', 'submitted', 'running'][i],
      );
    }
    const summary = rows.nth(1).locator('summary');
    await summary.focus();
    await summary.press('Enter');
    const timeline = rows.nth(1).getByRole('list', { name: '执行时间线' });
    await expect(timeline).toContainText('execution.ts');
    await expect(timeline).toContainText('已完成');
    await expect(group).not.toContainText('private thought');
    const spinner = state(1).locator('svg');
    const orientation = () => spinner.evaluate((el) => el.getScreenCTM().a);
    const rotation = await orientation();
    await expect.poll(orientation).not.toEqual(rotation);
    const elapsed = rows.nth(1).locator('.task-elapsed');
    const time = await elapsed.innerText();
    await expect(elapsed).not.toHaveText(time);
    await expectFocusClearance(summary);
    await capture(host, info, '多人执行与时间线-暗色');
    await assertFits(host);
    await page.setViewportSize({ width: 320, height: 990 });
    await page.evaluate(() => window.teamsHost.theme('light'));
    await expect(timeline).toBeVisible();
    await expectFocusClearance(summary);
    await assertFits(host);
    await capture(host, info, '窄窗展开-亮色');
    const pending = await waitFor(connection, ids[2], metadata, settled);
    await approve(pending);
    await connection.invoke('team_cancel', { taskId: ids[3] }, metadata);
    await connection.invoke('team_cancel', { taskId: ids[1] }, metadata);
    const raced = await waitFor(connection, ids[1], metadata, settled);
    expect(raced.status).toBe('submitted');
    await approve(raced);
    await expect(state(3)).toHaveAttribute('data-status', 'cancelled');
    for (let i = 0; i < 3; i++) {
      await expect(state(i)).toHaveAttribute('data-status', 'accepted');
    }
    await expect(timeline).toBeVisible();
    await page.setViewportSize({ width: 760, height: 820 });
    await expect(rows.nth(1).locator('.task-markdown strong')).toHaveText('已复核');
    await expect(rows.nth(1).locator('.task-markdown code')).toHaveText('execution.ts');
    await summary.press('Space');
    await expect(timeline).toBeHidden();
    await capture(host, info, '逐项验收与取消');
    expect(host.operations.every((op) => op.name === 'team_group_progress')).toBe(true);
  } finally {
    await admin.close(info);
  }
});
