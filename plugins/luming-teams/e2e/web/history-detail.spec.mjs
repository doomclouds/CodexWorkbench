import { test as base, expect } from '@playwright/test';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { memberInput } from '../../tests/support/member.mjs';
import { request } from '../../tests/support/task.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

const test = base.extend({
  admin: async ({ context }, use, info) => {
    const fixture = await setupAdmin(context);
    try {
      await use(fixture);
    } finally {
      await fixture.close(info);
    }
  },
});

async function openTasks(admin, page) {
  const host = await admin.open(page);
  await host.frame.getByRole('tab', { name: '任务', exact: true }).click();

  return host;
}

async function openTask(frame, title) {
  await frame.locator('.admin-directory-target').getByText(title, { exact: true }).click();
  await frame.locator('.admin-batch-task-row').filter({ hasText: title }).click();
  await expect(
    frame.getByRole('article').getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
}

async function selectDetailTab(frame, name) {
  await frame.getByRole('article').getByRole('tab', { name, exact: true }).click();
}

async function assertReadable(host) {
  await assertFits(host);
  const article = host.frame.getByRole('article');
  expect(await article.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
}

test('两次任务使用同名模型，历史保留各自的执行快照，并按条件核对验收结论', async ({
  page,
  admin,
}, info) => {
  const { provider, members } = admin.configuration;
  const large = 'model-' + 'long'.repeat(20) + '-large';
  const entryPath = join(admin.directory, 'duplicate-models.mjs');
  writeFileSync(
    entryPath,
    readFileSync(admin.fixtureFile, 'utf8')
      .replace("name: 'Small'", "name: '同名模型'")
      .replace("name: 'Large'", "name: '同名模型'")
      .replaceAll('model-large', large),
  );
  const first = provider.list()[0];
  provider.update(first.id, first.revision, { settings: { ...first.settings, entryPath } });
  const member = members.create(memberInput('原复核员', { reasoningEffort: 'medium' }));
  await admin.delegate(member.id, admin.project, 'trial-a', 'accept', { title: '初次核查' });
  members.update(member.id, member.revision, {
    name: '新复核员',
    modelId: large,
    reasoningEffort: 'high',
  });
  await admin.delegate(member.id, admin.project, 'trial-b', 'reject', {
    title: '再次核查',
    acceptanceCriteria: [
      { id: 'focus', description: '确认焦点' },
      { id: 'layout', description: '检查视口' },
    ],
  });

  const host = await openTasks(admin, page);
  const { frame } = host;
  await openTask(frame, '初次核查');
  const detail = frame.getByRole('article');
  await selectDetailTab(frame, '任务要求');
  const metadata = detail.locator('.admin-detail-metadata');
  await expect(metadata.getByText('同名模型', { exact: true })).toBeVisible();
  await capture(host, info, '初次核查的执行快照');
  await expect(metadata.getByText('model-small', { exact: true })).toBeVisible();
  await expect(metadata).toContainText('原复核员');
  await expect(metadata).toContainText('medium');
  await expect(metadata).not.toContainText(large);
  await expect(detail.locator('header')).toContainText('验收通过');
  await assertReadable(host);
  await selectDetailTab(frame, '验收记录');
  await expect(detail).toContainText('已复核');

  await openTask(frame, '再次核查');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await selectDetailTab(frame, '任务要求');
  await expect(metadata.getByText('同名模型', { exact: true })).toBeVisible();
  await expect(metadata).toContainText('新复核员');
  await expect(metadata).toContainText('high');
  await expect(metadata).not.toContainText('model-small');
  const modelId = metadata.getByText(large, { exact: true });
  await modelId.focus();
  expect(await modelId.evaluate((node) => node.ownerDocument.getSelection().toString())).toBe(
    large,
  );
  await expect(detail.locator('header')).toContainText('验收未通过');
  await expect(detail).toContainText('确认渲染范围');
  await expect(detail).toContainText('检查窄窗布局');
  await expect(detail.getByRole('tab')).toHaveText([
    '成员交付',
    '任务要求',
    '任务进展',
    '验收记录',
  ]);
  await assertReadable(host);
  await capture(host, info, '窄窗核对同名模型的完整 ID');
  await selectDetailTab(frame, '成员交付');
  await expect(detail).toContainText('fixture: ');
  await selectDetailTab(frame, '验收记录');

  const focus = detail.getByRole('listitem').filter({ hasText: '确认焦点' });
  await expect(focus).toHaveCount(1);
  await expect(focus).toContainText('未通过');
  await expect(focus).toContainText('检查键盘焦点');
  await expect(focus).not.toContainText('独立比对视口和焦点顺序');
  await expect(detail.getByRole('listitem').filter({ hasText: '检查视口' })).toContainText(
    '核对尺寸',
  );
  await expect(detail).toContainText('请补充验证');
  await detail.getByText(/独立比对视口和焦点顺序/u).scrollIntoViewIfNeeded();
  await capture(host, info, '按条件核对结论与独立验收证据');
});

test('任务详情安全排版 Markdown，支持明暗主题、窄窗和完整时间线', async ({ page, admin }, info) => {
  const reply = [
    '## 检查报告',
    '',
    '中文**「通过。」**继续，中文**（复核结果）**可用，**强调。**继续。',
    '内联 `src/view.ts`、*说明* 与 ~~旧结果~~。',
    '实体 &amp; &lt;tag&gt;，保留 \\*\\*字面量\\*\\*。',
    '',
    '- 第一项',
    '  - 嵌套项',
    '- [x] 第二项',
    '',
    '1. 核对',
    '2. 验收',
    '',
    '| 文件 | 状态 | 内容 | 位置 | 依据 | 结论 |',
    '| --- | :---: | --- | --- | --- | --- |',
    '| view.ts | 通过 | 长内容 | 项目甲 | 已核对 | 无问题 |',
    '',
    '```ts',
    'const value = "' + 'long'.repeat(70) + '";',
    'console.log(value);',
    '```',
    '',
    '[网页](https://example.invalid/link)',
    '![外部图](https://example.invalid/image.png)',
    '[危险链接](javascript:alert(1))',
    '',
    '<img src="https://example.invalid/raw.png" onerror="alert(1)">',
    '<script>alert(1)</script>',
  ].join('\n');
  const entryPath = join(admin.directory, 'markdown-agent.mjs');
  writeFileSync(
    entryPath,
    readFileSync(admin.fixtureFile, 'utf8').replace(
      /chunk\(sessionId, 'fixture: '\);\r?\n  chunk\(sessionId, text\);/u,
      'chunk(sessionId, ' + JSON.stringify(reply) + ');',
    ),
  );
  const { provider, members } = admin.configuration;
  const initial = provider.list()[0];
  provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, entryPath },
  });
  const member = members.create(memberInput('排版核对员'));
  await admin.delegate(member.id, admin.project, 'markdown', 'accept', {
    title: 'Markdown 排版',
    objective: '检查 **目标**',
    instructions: '使用 `src/view.ts` 核对。',
  });
  const host = await openTasks(admin, page);
  const { frame } = host;
  const external = [];
  const dialogs = [];
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) {
      external.push(request.url());
    }
  });
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });

  await openTask(frame, 'Markdown 排版');
  const detail = frame.getByRole('article');
  await selectDetailTab(frame, '任务要求');
  await expect(detail.locator('.task-markdown strong').filter({ hasText: '目标' })).toBeVisible();
  await selectDetailTab(frame, '成员交付');
  const delivery = detail.getByRole('tabpanel', { name: '成员交付' });
  await expect(delivery.getByRole('heading', { name: '检查报告' })).toBeVisible();
  await expect(delivery.locator('strong')).toHaveText(['「通过。」', '（复核结果）', '强调。']);
  await expect(delivery.locator('code').first()).toHaveText('src/view.ts');
  await expect(delivery).toContainText('实体 & <tag>，保留 **字面量**。');
  await expect(delivery.getByText('嵌套项', { exact: true })).toBeVisible();
  await expect(delivery.getByRole('columnheader', { name: '状态' })).toBeVisible();
  await expect(delivery.locator('pre')).toContainText('console.log(value)');
  await expect(delivery.locator('a, img, script, [onerror]')).toHaveCount(0);
  await expect(delivery).toContainText('https://example.invalid/image.png');
  await expect(delivery).toContainText('javascript:alert(1)');
  await expect(delivery).toContainText('<script>alert(1)</script>');
  expect(external).toEqual([]);
  expect(dialogs).toEqual([]);

  await selectDetailTab(frame, '任务进展');
  const tools = detail.getByRole('checkbox', { name: '显示工具活动' });
  await expect(tools).not.toBeChecked();
  await tools.check();
  const timeline = detail.getByRole('list', { name: '任务进展' });
  await expect(timeline.getByRole('listitem')).toHaveCount(6);
  const expand = detail.getByRole('button', { name: /查看较早的 .* 条记录/u });
  await expect(expand).toBeVisible();
  await expand.click();
  await expect(detail.getByRole('button', { name: '收起较早记录' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(await timeline.getByRole('listitem').count()).toBeGreaterThan(6);
  const timestamps = await timeline
    .locator('time')
    .evaluateAll((items) => items.map((item) => item.dateTime));
  expect(timestamps).toEqual([...timestamps].sort((left, right) => right.localeCompare(left)));
  await capture(host, info, '展开任务进展');
  await detail.getByRole('button', { name: '收起较早记录' }).click();
  await expect(timeline.getByRole('listitem')).toHaveCount(6);

  await selectDetailTab(frame, '成员交付');
  await delivery.getByRole('heading', { name: '检查报告' }).scrollIntoViewIfNeeded();
  await assertReadable(host);
  await capture(host, info, '明亮主题 Markdown 正文');
  await page.setViewportSize({ width: 320, height: 720 });
  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await delivery.getByRole('heading', { name: '检查报告' }).scrollIntoViewIfNeeded();
  await assertReadable(host);
  await capture(host, info, '窄窗暗色 Markdown 正文');
  const table = delivery.getByRole('region', { name: '表格' });
  await table.focus();
  await expect(table).toBeFocused();
  expect(await table.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  const code = delivery.locator('pre');
  await code.focus();
  await expect(code).toBeFocused();
  expect(await code.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  await capture(host, info, '窄窗可滚动表格与代码');
  expect(external).toEqual([]);
  expect(dialogs).toEqual([]);
});

test('管理面板历史列表和详情的执行图标持续转动，并尊重减少动效设置', async ({
  page,
  admin,
}, info) => {
  const { provider } = admin.configuration;
  const initial = provider.list()[0];
  provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, promptTimeoutMs: 30000 },
  });
  const member = admin.configuration.members.create(memberInput('执行动画核对员'));
  const { connection, metadata } = await admin.model();
  const start = await connection.invoke(
    'team_start',
    request(member.id, 'spinner', { title: '进行中的任务', instructions: '[[cancel-me]]' }),
    metadata,
  );
  const { taskId } = start.structuredContent;
  const host = await openTasks(admin, page);
  const { frame } = host;
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await frame.locator('.admin-directory-target').getByText('进行中的任务', { exact: true }).click();
  const row = frame.locator('.admin-batch-task-row').filter({ hasText: '进行中的任务' });
  const rowSpinner = row.locator('.teams-ui-spinner');
  await expect(rowSpinner).toBeVisible();
  async function expectSpinning(spinner) {
    const orientation = () => spinner.evaluate((element) => element.getScreenCTM().a);
    const initial = await orientation();
    await expect.poll(orientation).not.toEqual(initial);
  }
  await expectSpinning(rowSpinner);
  await row.click();
  const detail = frame.getByRole('article');
  const detailSpinner = detail.locator('.admin-task-title .teams-ui-spinner');
  await expect(detailSpinner).toBeVisible();
  await expectSpinning(detailSpinner);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(detailSpinner).toHaveCSS('animation-name', 'none');
  await capture(host, info, '运行中详情与减少动效');
  await connection.invoke('team_cancel', { taskId }, metadata);
  await expect(detail.locator('.admin-task-title')).toContainText('已取消');
  await expect(detailSpinner).toHaveCount(0);
});

test('打开历史后成员改名、项目重名，当前项目目录与执行快照保持正确', async ({
  page,
  admin,
}, info) => {
  const { members } = admin.configuration;
  const member = members.create(memberInput('原复核员'));
  await admin.delegate(member.id, admin.project, 'original', 'accept', { title: '当前项目任务' });
  const host = await openTasks(admin, page);
  const { frame } = host;
  const directory = frame.locator('.admin-directory-target');
  await expect(directory.getByText('当前项目任务', { exact: true })).toBeVisible();

  const sibling = join(admin.other, '项目甲');
  cpSync(join(admin.project, 'src'), join(sibling, 'src'), { recursive: true });
  await admin.delegate(member.id, sibling, 'sibling', 'accept', { title: '同名项目任务' });
  members.update(member.id, member.revision, { name: '新复核员' });
  await frame
    .locator('html')
    .evaluate((node) => node.ownerDocument.defaultView.dispatchEvent(new Event('focus')));

  await expect(directory.getByText('当前项目任务', { exact: true })).toBeVisible();
  await expect(directory.getByText('同名项目任务', { exact: true })).toHaveCount(0);
  await capture(host, info, '历史目录仅显示宿主当前项目的任务');
  await openTask(frame, '当前项目任务');
  await selectDetailTab(frame, '任务要求');
  await expect(frame.locator('.admin-execution')).toContainText(member.name);
  await expect(frame.locator('.admin-execution')).not.toContainText('新复核员');
  await capture(host, info, '执行快照保留原成员名');
  await frame.getByRole('tab', { name: '成员', exact: true }).click();
  await expect(
    frame.locator('.admin-directory-target').getByText('新复核员', { exact: true }),
  ).toBeVisible();
});

test('区分开始与派发时间，推理强度只在显式空值时显示默认', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('时间核验员'));
  await admin.delegate(member.id, admin.project, 'empty', 'accept', { title: '显式默认' });
  await admin.delegate(member.id, admin.project, 'omitted', 'accept', { title: '未记录强度' });
  const host = await openTasks(admin, page);
  const { frame, connection } = host;
  const call = connection.call;
  connection.call = async (name, args, metadata) => {
    const result = await call(name, args, metadata);
    if (args.command.action === 'detail') {
      const snapshot = result.structuredContent.value;
      if (snapshot.request.title === '显式默认') {
        const created = Date.UTC(2026, 11, 19);
        Object.assign(snapshot, {
          createdAt: created,
          startedAt: created + 60_000,
          dispatchStartedAt: created + 180_000,
          finishedAt: created + 300_000,
          reasoningEffort: '',
        });
      } else {
        delete snapshot.reasoningEffort;
      }
    }

    return result;
  };

  await openTask(frame, '显式默认');
  const detail = frame.getByRole('article');
  await selectDetailTab(frame, '任务要求');
  await expect(detail.locator('.admin-task-times span')).toHaveText([
    /^创建 .*08:00$/u,
    /^开始 .*08:01$/u,
    /^派发 .*08:03$/u,
    /^结束 .*08:05$/u,
  ]);
  await expect(detail.getByText('推理强度', { exact: true })).toBeVisible();
  await expect(detail.getByText('默认（空字符串）', { exact: true })).toBeVisible();
  await capture(host, info, '开始与派发各自的时间和显式默认强度');
  await openTask(frame, '未记录强度');
  await selectDetailTab(frame, '任务要求');
  await expect(detail.getByRole('heading', { name: '未记录强度' })).toBeVisible();
  await expect(detail.locator('.admin-execution')).not.toContainText('推理强度');
  await expect(detail.locator('.admin-execution')).not.toContainText('默认');
});

test('开始后派发前失败只展示配置模型，保留原因和待核对条件', async ({ page, admin }, info) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const { provider, members } = admin.configuration;
  const first = provider.list()[0];
  provider.update(first.id, first.revision, {
    settings: { ...first.settings, entryPath: join(admin.directory, 'missing.mjs') },
  });
  const member = members.create(memberInput('离线检查员', { reasoningEffort: 'high' }));
  const { connection, metadata } = await admin.model();
  const start = await connection.invoke('team_start', request(member.id, 'offline'), metadata);
  const { taskId } = start.structuredContent;
  const result = await connection.invoke('team_wait', { taskId }, metadata);
  expect(result.structuredContent.status).toBe('failed');
  const host = await openTasks(admin, page);
  const { frame } = host;
  await openTask(frame, '检查缩放');
  const detail = frame.getByRole('article');
  await selectDetailTab(frame, '任务要求');
  await expect(detail.getByText('配置模型', { exact: true })).toBeVisible();
  await expect(detail).toContainText('model-small');
  await expect(detail.getByText('配置推理强度', { exact: true })).toBeVisible();
  await expect(detail.locator('.admin-task-times span')).toHaveText([
    /^创建 /u,
    /^开始 /u,
    /^结束 /u,
  ]);
  await expect(detail.getByText(/^(模型|执行模型|执行成员|推理强度)$/u)).toHaveCount(0);
  await expect(detail.locator('header')).toContainText('执行失败');
  await expect(detail.locator('header .admin-error')).toHaveText(/\S/u);
  await selectDetailTab(frame, '验收记录');
  await expect(detail).toContainText('暂无验收结论');
  await expect(detail).toContainText('确认焦点');
  await assertReadable(host);
  await capture(host, info, '派发前失败的配置、时间和原因');
});
