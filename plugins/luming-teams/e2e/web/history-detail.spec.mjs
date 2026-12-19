import { test as base, expect } from '@playwright/test';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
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

async function openMember(admin, page, name) {
  const host = await admin.open(page);
  await host.frame.locator('.admin-directory-target').filter({ hasText: name }).click();

  return host;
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

  const host = await openMember(admin, page, '新复核员');
  const { frame } = host;
  await frame.getByText('项目甲', { exact: true }).click();
  await frame.getByText('初次核查', { exact: true }).click();
  const detail = frame.getByRole('article');
  const metadata = detail.locator('.admin-detail-metadata');
  await expect(metadata.getByText('同名模型', { exact: true })).toBeVisible();
  await capture(host, info, '初次核查的执行快照');
  await expect(metadata.getByText('model-small', { exact: true })).toBeVisible();
  await expect(metadata).toContainText('原复核员');
  await expect(metadata).toContainText('medium');
  await expect(metadata).not.toContainText(large);
  await expect(detail.locator('header')).toContainText('验收通过');
  await expect(detail.locator('header')).toContainText('已复核');
  await assertReadable(host);

  await frame.getByRole('button', { name: '任务历史', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await frame.getByText('再次核查', { exact: true }).click();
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
  await expect(detail).toContainText('fixture: ');
  await expect(detail.getByRole('heading', { level: 3 })).toHaveText([
    '任务目标',
    '成员交付',
    '验收条件与结论',
  ]);
  await assertReadable(host);
  await capture(host, info, '窄窗核对同名模型的完整 ID');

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

test('打开历史后成员改名、项目重名，导航更新且执行快照保留原名', async ({ page, admin }, info) => {
  const { members } = admin.configuration;
  const member = members.create(memberInput('原复核员'));
  await admin.delegate(member.id, admin.project, 'original', 'accept', { title: '当前项目任务' });
  const host = await openMember(admin, page, member.name);
  const { frame } = host;
  await frame.getByText('项目甲', { exact: true }).click();
  await expect(frame.getByRole('heading', { name: '项目甲', exact: true })).toBeVisible();
  await expect(frame.getByText('当前项目任务', { exact: true })).toBeVisible();

  const sibling = join(admin.other, '项目甲');
  cpSync(join(admin.project, 'src'), join(sibling, 'src'), { recursive: true });
  await admin.delegate(member.id, sibling, 'sibling', 'accept', { title: '同名项目任务' });
  members.update(member.id, member.revision, { name: '新复核员' });
  await frame
    .locator('html')
    .evaluate((node) => node.ownerDocument.defaultView.dispatchEvent(new Event('focus')));

  const back = frame.getByRole('button', { name: '新复核员', exact: true });
  await expect(back).toBeVisible();
  await expect(
    frame.getByRole('heading', { name: basename(admin.directory) + '/项目甲', exact: true }),
  ).toBeVisible();
  await expect(frame.getByText('同名项目任务', { exact: true })).toHaveCount(0);
  await capture(host, info, '历史导航显示新成员名和当前项目路径');
  await frame.getByText('当前项目任务', { exact: true }).click();
  await expect(frame.locator('.admin-execution')).toContainText(member.name);
  await expect(frame.locator('.admin-execution')).not.toContainText('新复核员');
  await capture(host, info, '执行快照保留原成员名');
  await frame.getByRole('button', { name: '任务历史', exact: true }).click();
  await back.click();
  await expect(frame.getByText('当前项目', { exact: true })).toBeVisible();
});

test('区分开始与派发时间，推理强度只在显式空值时显示默认', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('时间核验员'));
  await admin.delegate(member.id, admin.project, 'empty', 'accept', { title: '显式默认' });
  await admin.delegate(member.id, admin.project, 'omitted', 'accept', { title: '未记录强度' });
  const host = await openMember(admin, page, member.name);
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

  await frame.getByText('项目甲', { exact: true }).click();
  await frame.getByText('显式默认', { exact: true }).click();
  const detail = frame.getByRole('article');
  await expect(detail.locator('.admin-task-times span')).toHaveText([
    /^创建 .*08:00$/u,
    /^开始 .*08:01$/u,
    /^派发 .*08:03$/u,
    /^结束 .*08:05$/u,
  ]);
  await expect(detail.getByText('推理强度', { exact: true })).toBeVisible();
  await expect(detail.getByText('默认（空字符串）', { exact: true })).toBeVisible();
  await capture(host, info, '开始与派发各自的时间和显式默认强度');
  await frame.getByRole('button', { name: '任务历史', exact: true }).click();
  await frame.getByText('未记录强度', { exact: true }).click();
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
  const host = await openMember(admin, page, member.name);
  const { frame } = host;
  await frame.getByRole('button', { name: '查看当前项目任务' }).click();
  await frame.getByText('检查缩放', { exact: true }).click();
  const detail = frame.getByRole('article');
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
  await expect(detail).toContainText('暂无验收结论');
  await expect(detail).toContainText('确认焦点');
  await assertReadable(host);
  await capture(host, info, '派发前失败的配置、时间和原因');
});
