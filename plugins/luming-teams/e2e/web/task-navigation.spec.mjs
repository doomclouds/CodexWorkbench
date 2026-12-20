import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

function directory(frame, title) {
  return frame.locator('.admin-directory-target').filter({
    has: frame.getByText(title, { exact: true }),
  });
}

function taskRow(frame, title) {
  return frame.locator('.admin-batch-task-row').filter({
    has: frame.getByText(title, { exact: true }),
  });
}

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

async function openDirectory(host) {
  await host.frame.getByRole('tab', { name: '任务', exact: true }).click();
  await expect(host.frame.getByRole('searchbox', { name: '搜索任务' })).toBeVisible();
}

async function settlePair(connection, metadata, started, review) {
  const ids = started.structuredContent.tasks.map(({ taskId }) => taskId);
  expect(new Set(ids).size).toBe(2);
  for (const [index, taskId] of ids.entries()) {
    const delivery = await waitFor(connection, taskId, metadata, settled);
    expect(delivery.status).toBe('submitted');
    if (!review) {
      continue;
    }

    await connection.invoke(
      'team_review',
      {
        taskId,
        reviewToken: delivery.reviewToken,
        ...verdict(delivery.revision, index === 0 ? 'accept' : 'reject'),
      },
      metadata,
    );
  }
}

test('任务入口按批次管理两成员实际委派，切换详情、搜索、重开及当前项目隔离', async ({
  context,
  page,
}, info) => {
  const admin = await setupAdmin(context);
  try {
    const first = admin.configuration.members.create(memberInput('布局复核员'));
    const second = admin.configuration.members.create(memberInput('焦点复核员'));
    const groupTitle = '界面交付联合核查';
    const firstTitle = '布局证据检查';
    const secondTitle = '键盘交互核查';
    const standalone = '单独回归任务';
    const otherTitle = '其他项目任务';
    const { connection, metadata } = await admin.model();
    const started = await connection.invoke(
      'team_start_group',
      {
        title: groupTitle,
        tasks: [
          request(first.id, 'navigation-layout', { title: firstTitle }),
          request(second.id, 'navigation-focus', { title: secondTitle }),
        ],
      },
      metadata,
    );
    await settlePair(connection, metadata, started, true);
    await admin.delegate(first.id, admin.project, 'navigation-standalone', 'accept', {
      title: standalone,
    });
    await admin.delegate(second.id, admin.other, 'navigation-other-project', 'accept', {
      title: otherTitle,
    });

    await page.setViewportSize({ width: 1100, height: 820 });
    const host = await admin.open(page);
    const { frame } = host;
    await openDirectory(host);
    await expect(directory(frame, groupTitle)).toHaveCount(1);
    await expect(directory(frame, standalone)).toHaveCount(1);
    await expect(directory(frame, firstTitle)).toHaveCount(0);
    await expect(directory(frame, secondTitle)).toHaveCount(0);
    await expect(directory(frame, otherTitle)).toHaveCount(0);
    await expect(frame.locator('.admin-directory-target:visible')).toHaveCount(2);
    await directory(frame, groupTitle).focus();
    await expect(directory(frame, groupTitle)).toBeFocused();
    await directory(frame, groupTitle).press('Enter');
    await expect(
      frame.getByRole('main').getByRole('heading', { name: groupTitle, exact: true }),
    ).toBeVisible();
    await expect(frame.locator('.admin-batch-task-row')).toHaveCount(2);
    await expect(taskRow(frame, firstTitle)).toContainText(first.name);
    await expect(taskRow(frame, firstTitle)).toContainText('验收通过');
    await expect(taskRow(frame, secondTitle)).toContainText(second.name);
    await expect(taskRow(frame, secondTitle)).toContainText('验收未通过');
    await capture(host, info, '当前项目批次目录与两位成员真实执行记录');

    await taskRow(frame, firstTitle).press('Enter');
    const detail = frame.getByRole('article');
    await expect(detail.getByRole('heading', { name: firstTitle, exact: true })).toBeVisible();
    await expect(detail.getByRole('tab')).toHaveText([
      '成员交付',
      '任务要求',
      '执行时间线',
      '验收记录',
    ]);
    await expect(detail.getByRole('tab', { name: '成员交付' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await detail.getByRole('tab', { name: '任务要求' }).click();
    await expect(detail.locator('.admin-execution')).toContainText(first.name);
    await detail.getByRole('tab', { name: '验收记录' }).click();
    await expect(detail).toContainText('独立比对视口和焦点顺序');
    await capture(host, info, '第一位成员的独立验收记录');
    await button(frame, '下一项任务').click();
    await expect(detail.getByRole('heading', { name: secondTitle, exact: true })).toBeVisible();
    await detail.getByRole('tab', { name: '验收记录' }).click();
    await expect(detail).toContainText('请补充验证');
    await capture(host, info, '后一项任务保留自身验收结果');
    await button(frame, '上一项任务').click();
    await expect(detail.getByRole('heading', { name: firstTitle, exact: true })).toBeVisible();
    await button(frame, groupTitle).click();
    await expect(frame.locator('.admin-batch-task-row')).toHaveCount(2);

    const search = frame.getByRole('searchbox', { name: '搜索任务' });
    await search.fill(standalone);
    await expect(frame.locator('.admin-directory-target:visible')).toHaveCount(1);
    await directory(frame, standalone).click();
    await expect(frame.locator('.admin-batch-task-row')).toHaveCount(1);
    await taskRow(frame, standalone).click();
    await expect(detail.getByRole('heading', { name: standalone, exact: true })).toBeVisible();
    await capture(host, info, '搜索独立历史任务并进入单项批次');

    await page.close();
    const reopenedPage = await admin.newPage();
    await reopenedPage.setViewportSize({ width: 390, height: 760 });
    const reopened = await admin.open(reopenedPage, { theme: 'dark' });
    await openDirectory(reopened);
    await expect(reopened.frame.locator('.admin-directory-target:visible')).toHaveCount(2);
    await expect(directory(reopened.frame, groupTitle)).toHaveCount(1);
    await directory(reopened.frame, groupTitle).press('Enter');
    await expect(reopened.frame.locator('.admin-batch-task-row')).toHaveCount(2);
    await assertFits(reopened);
    await capture(reopened, info, '暗色窄窗重开后批次与原有任务无重复');
    await taskRow(reopened.frame, secondTitle).press('Enter');
    await expect(
      reopened.frame.getByRole('article').getByRole('heading', { name: secondTitle, exact: true }),
    ).toBeVisible();
    await assertFits(reopened);
    await capture(reopened, info, '暗色窄窗单任务详情');
    await button(reopened.frame, groupTitle).click();
    await button(reopened.frame, '返回任务目录').click();
    await expect(directory(reopened.frame, groupTitle)).toBeVisible();

    const other = await admin.open(await admin.newPage(), {
      root: admin.other,
      threadId: 'navigation-other',
    });
    await openDirectory(other);
    await expect(directory(other.frame, otherTitle)).toHaveCount(1);
    await expect(directory(other.frame, groupTitle)).toHaveCount(0);
    await expect(directory(other.frame, standalone)).toHaveCount(0);
    await expect(other.frame.locator('.admin-directory-target:visible')).toHaveCount(1);
    await capture(other, info, '另一个宿主项目完全隔离任务目录');
  } finally {
    await admin.close(info);
  }
});

test('短窗任务目录同时展示项目、筛选和同名批次的不同状态', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const first = admin.configuration.members.create(memberInput('布局复核员'));
    const second = admin.configuration.members.create(memberInput('焦点复核员'));
    const { connection, metadata } = await admin.model();
    const title = '界面交付联合核查';
    for (const round of ['reviewed', 'pending']) {
      const started = await connection.invoke(
        'team_start_group',
        {
          title,
          tasks: [
            request(first.id, round + '-layout', { title: '首屏边界' }),
            request(second.id, round + '-focus', { title: '键盘焦点' }),
          ],
        },
        metadata,
      );
      await settlePair(connection, metadata, started, round === 'reviewed');
    }
    await page.setViewportSize({ width: 420, height: 345 });
    const host = await admin.open(page, { theme: 'dark' });
    const { frame } = host;
    await openDirectory(host);
    const rows = directory(frame, title);
    await expect(rows).toHaveCount(2);
    const search = frame.getByRole('searchbox');
    const filter = frame.getByRole('combobox', { name: '任务状态' });
    for (const width of [420, 320]) {
      await page.setViewportSize({ width, height: 345 });
      await expect(frame.getByText('项目甲', { exact: true })).toBeInViewport();
      await expect(rows.first()).toBeInViewport({ ratio: 1 });
      await expect(rows.last()).toBeInViewport({ ratio: 1 });
      expect((await search.boundingBox()).y).toBe((await filter.boundingBox()).y);
      await assertFits(host);
      await capture(host, info, width + 'px 短窗同名批次和状态');
    }
    await expect(rows.first()).toContainText('2 人待验收');
    await expect(rows.last()).toContainText('1 人验收未通过');
    await search.fill('焦点复核员');
    await filter.selectOption('rejected');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('1 人验收未通过');
    await rows.click();
    await expect(taskRow(frame, '键盘焦点')).toContainText('验收未通过');
    await button(frame, '返回任务目录').click();
    await expect(search).toHaveValue('焦点复核员');
    await expect(filter).toHaveValue('rejected');
  } finally {
    await admin.close(info);
  }
});

test('长项目名不会被任务搜索框遮挡，末尾仍可读', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const name =
      'CodexWorkbench-Luming-Teams-Workspace-Automation-Integration-Testing-Regression-Windows-Release-Candidate';
    const root = join(admin.directory, name);
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'view.ts'), 'export const width = 320;\n');
    const member = admin.configuration.members.create(memberInput('布局复核员'));
    await admin.delegate(member.id, root, 'long-project', 'accept', { title: '验证目录布局' });
    const host = await admin.open(page, { root });
    await openDirectory(host);
    const project = host.frame.getByText(name, { exact: true });
    const task = directory(host.frame, '验证目录布局');
    await expect(task).toBeVisible();
    const search = host.frame.getByRole('searchbox');
    for (const width of [691, 690, 420, 320]) {
      await page.setViewportSize({ width, height: 345 });
      await expect(project).toBeVisible();
      const bounds = await project.evaluate((el) => {
        const parent = el.parentElement;
        const rect = parent.getBoundingClientRect();
        const text = el.getBoundingClientRect();
        return (
          getComputedStyle(parent).overflowY === 'auto' ||
          (text.top >= rect.top && text.bottom <= rect.bottom)
        );
      });
      expect(bounds).toBe(true);
      await project.evaluate((el) => el.scrollIntoView({ block: 'end' }));
      const box = await project.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual((await search.boundingBox()).y);
      await expect(task).toBeInViewport();
      await assertFits(host);
      await capture(host, info, width + 'px 长项目名与搜索框');
    }
  } finally {
    await admin.close(info);
  }
});

test('从四人审查批次定位待验收成员，阅读交付后返回原行', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const { provider, members } = admin.configuration;
    const current = provider.list()[0];
    const entryPath = join(admin.directory, 'report.mjs');
    const report = [
      '## 审查结论',
      '',
      '已检查取消与交付的竞争条件，未发现重复执行。',
      '',
      '## 核查依据',
      '',
      '- 取消先到达时，等待提供方回执。',
      '- 交付先到达时，保留完整结果。',
      '',
      '| 检查项 | 代码位置 | 结果 |',
      '| --- | --- | --- |',
      '| 请求去重 | `store.ts:57–74` | 已核对 |',
      '| 取消与交付 | `execution.ts:12–43` | 已核对 |',
    ].join('\n');
    writeFileSync(
      entryPath,
      readFileSync(admin.fixtureFile, 'utf8')
        .replace("name: 'Small'", "name: 'DeepSeek-V4.1-Flash'")
        .replace(
          /chunk\(sessionId, 'fixture: '\);\r?\n  chunk\(sessionId, text\);/u,
          'chunk(sessionId,' + JSON.stringify(report) + ');',
        ),
    );
    provider.update(current.id, current.revision, { settings: { ...current.settings, entryPath } });
    const roles = [
      ['代码调查员', 'owl', '追踪任务生命周期'],
      ['质量审查员', 'fox', '审查并发与异常恢复'],
      ['测试分析师', 'rabbit', '核对测试覆盖缺口'],
      ['方案质疑者', 'frog', '检验架构与简化方案'],
    ];
    const tasks = roles.map(([name, avatar, title], i) => {
      const member = members.create(memberInput(name, { avatar, reasoningEffort: 'high' }));
      return request(member.id, 'batch-' + i, { title });
    });
    const { connection, metadata } = await admin.model();
    const title = '鹿鸣团队可靠性审查';
    const group = await connection.invoke('team_start_group', { title, tasks }, metadata);
    for (const [index, { taskId }] of group.structuredContent.tasks.entries()) {
      const done = await waitFor(connection, taskId, metadata, settled);
      expect(done.status).toBe('submitted');
      if (index !== 1) {
        await connection.invoke(
          'team_review',
          { taskId, reviewToken: done.reviewToken, ...verdict(done.revision) },
          metadata,
        );
      }
    }
    await page.setViewportSize({ width: 1360, height: 860 });
    const host = await admin.open(page, { theme: 'dark' });
    const { frame } = host;
    await expect(frame.getByText('项目会话', { exact: true })).toHaveCount(0);
    await openDirectory(host);
    await directory(frame, title).click();
    await expect(frame.locator('.admin-batch-task-row')).toHaveCount(4);
    const target = taskRow(frame, tasks[1].title);
    await target.focus();
    await expect(target).toContainText('待验收');
    await capture(host, info, '四人审查批次');
    await target.press('Enter');
    await expect(frame.getByRole('article').getByRole('table')).toBeVisible();
    await expect(frame.getByRole('heading', { name: '审查结论' })).toBeVisible();
    await capture(host, info, '审查员任务详情');
    await button(frame, title).click();
    await expect(target).toBeFocused();
    await frame.getByRole('searchbox', { name: '搜索任务' }).fill('质量审查员');
    await expect(directory(frame, title)).toHaveCount(1);
    await expect(frame.locator('.admin-batch-task-row')).toHaveCount(4);
    await assertFits(host);
  } finally {
    await admin.close(info);
  }
});

test('默认批次的详情跨窗口断点保留，筛选失配后仍可跟踪批次并返回目录', async ({
  page,
  context,
}, info) => {
  const admin = await setupAdmin(context);
  try {
    const member = admin.configuration.members.create(memberInput('任务跟踪员'));
    const { connection, metadata } = await admin.model();
    async function submit(id, title) {
      const started = await connection.invoke(
        'team_start',
        request(member.id, id, { title }),
        metadata,
      );

      return waitFor(connection, started.structuredContent.taskId, metadata, settled);
    }
    async function accept(task) {
      await connection.invoke(
        'team_review',
        { taskId: task.taskId, reviewToken: task.reviewToken, ...verdict(task.revision) },
        metadata,
      );
    }

    const inspected = await submit('navigation-active-detail', '默认批次详情');
    await page.setViewportSize({ width: 1100, height: 760 });
    const host = await admin.open(page);
    const { frame } = host;
    await openDirectory(host);
    const filter = frame.getByRole('combobox', { name: '任务状态' });
    const search = frame.getByRole('searchbox', { name: '搜索任务' });
    await filter.selectOption('submitted');
    const row = taskRow(frame, '默认批次详情');
    await row.press('Enter');
    const detail = frame.getByRole('article');
    await expect(detail).toBeVisible();
    const tab = detail.getByRole('tab', { name: '任务要求' });
    await tab.click();
    for (const width of [690, 691, 420]) {
      await page.setViewportSize({ width, height: 345 });
      await expect(detail).toBeVisible();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(tab).toBeFocused();
      await assertFits(host);
    }
    await accept(inspected);
    await expect(detail.locator('header')).toContainText('验收通过');
    await button(frame, '默认批次详情').click();
    await expect(row).toContainText('验收通过');
    await expect(row).toBeFocused();
    await capture(host, info, '筛选失配后返回最新批次任务');
    await button(frame, '返回任务目录').click();
    await expect(frame.getByText('未找到匹配的任务')).toBeVisible();
    await expect(filter).toHaveValue('submitted');
    await expect(search).toBeFocused();

    const overview = await submit('navigation-active-batch', '停留批次总览');
    await directory(frame, '停留批次总览').click();
    await expect(taskRow(frame, '停留批次总览')).toContainText('待验收');
    await accept(overview);
    await expect(taskRow(frame, '停留批次总览')).toContainText('验收通过');
    await expect(button(frame, '返回任务目录')).toBeVisible();
    await capture(host, info, '短窗批次总览失配后保留返回入口');
    await button(frame, '返回任务目录').click();
    await expect(frame.getByText('未找到匹配的任务')).toBeVisible();
    await expect(search).toBeFocused();
  } finally {
    await admin.close(info);
  }
});

test('任务目录和窄窗批次均展示目录刷新失败并允许重试', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const member = admin.configuration.members.create(memberInput('目录核对员'));
    await admin.delegate(member.id, admin.project, 'navigation-catalog', 'accept', {
      title: '目录读取回归',
    });
    await page.setViewportSize({ width: 420, height: 345 });
    const host = await admin.open(page);
    const { frame, connection } = host;
    await openDirectory(host);
    await expect(directory(frame, '目录读取回归')).toBeVisible();
    const call = connection.call;
    let unavailable = false;
    connection.call = async (...args) => {
      if (unavailable && args[1].command.action === 'catalog') {
        return { isError: true, content: [{ type: 'text', text: '目录暂时无法连接。' }] };
      }

      return call(...args);
    };
    async function failAndRetry(location) {
      unavailable = true;
      await frame.locator('html').evaluate((element) => {
        element.ownerDocument.defaultView.dispatchEvent(new Event('focus'));
      });
      const error = frame.getByRole('alert');
      await expect(error).toContainText('目录暂时无法连接');
      await expect(error).toContainText('内容可能已过期');
      if (location === '批次总览') {
        await expect(button(frame, '返回任务目录')).toBeInViewport();
        await expect(taskRow(frame, '目录读取回归').getByText('目录核对员')).toBeInViewport({
          ratio: 1,
        });
      }
      await capture(host, info, location + '的目录刷新失败');
      unavailable = false;
      await error.getByRole('button', { name: '重新读取' }).click();
      await expect(error).toHaveCount(0);
    }
    await failAndRetry('任务目录');
    await directory(frame, '目录读取回归').click();
    await failAndRetry('批次总览');
    await expect(taskRow(frame, '目录读取回归')).toContainText('验收通过');
    await button(frame, '返回任务目录').click();
    await expect(directory(frame, '目录读取回归')).toBeFocused();
  } finally {
    await admin.close(info);
  }
});
