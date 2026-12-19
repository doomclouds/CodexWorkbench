import { test as base, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { memberInput } from '../../tests/support/member.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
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

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function field(frame, name) {
  return frame.getByRole('textbox', { name, exact: true });
}

function modelControl(frame) {
  return frame.getByRole('combobox', { name: '模型', exact: true });
}

function directoryTarget(frame, name) {
  return frame.locator('.admin-directory-target').filter({
    has: frame.getByText(name, { exact: true }),
  });
}

function modelCaption(frame, name) {
  return directoryTarget(frame, name).locator('.admin-directory-text > span');
}

async function openMember(frame, name) {
  await directoryTarget(frame, name).click();
  await expect(frame.getByRole('main').getByRole('heading', { name, exact: true })).toBeVisible();
}

function diagnostics(host) {
  return host.operations.filter(({ args }) =>
    ['discoverOptions', 'testConnection'].includes(args.command.action),
  );
}

test('模型按需读取后目录、搜索与成员详情名称一致，任务快照仍使用执行时模型', async ({
  page,
  admin,
}, info) => {
  const first = admin.configuration.members.create(
    memberInput('历史核查员', { modelId: 'model-large', sortOrder: 1 }),
  );
  const second = admin.configuration.members.create(
    memberInput('交互核查员', { modelId: 'model-small', sortOrder: 2 }),
  );
  const unlisted = admin.configuration.members.create(
    memberInput('旧模型核查员', { modelId: 'unlisted-model', sortOrder: 3 }),
  );
  const provider = admin.configuration.provider.create({
    name: '另一个提供方',
    kind: 'acp',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const external = admin.configuration.members.create(
    memberInput('独立提供方成员', { providerId: provider.id, modelId: 'model-small' }),
  );

  const model = await admin.model();
  const { connection, metadata } = model;
  const input = request(first.id, 'old-model', { title: '历史模型核对' });
  const started = await connection.invoke('team_start', input, metadata);
  const { taskId } = started.structuredContent;
  const delivery = (await connection.invoke('team_wait', { taskId }, metadata)).structuredContent;
  expect(delivery.status).toBe('submitted');
  await connection.invoke(
    'team_review',
    { taskId, reviewToken: delivery.reviewToken, ...verdict(delivery.revision) },
    metadata,
  );

  await page.setViewportSize({ width: 1000, height: 700 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, first.name);
  await expect(modelCaption(frame, first.name)).toHaveText('model-large');
  await expect(modelControl(frame).locator('option:checked')).toHaveText('model-large');
  expect(diagnostics(host)).toHaveLength(0);
  await capture(host, info, '读取前保留原值');

  await button(frame, '刷新模型').click();
  await expect(modelControl(frame).locator('option:checked')).toHaveText('Large');
  await expect(modelCaption(frame, first.name)).toHaveText('Large');
  await expect(modelCaption(frame, second.name)).toHaveText('Small');
  await expect(modelCaption(frame, unlisted.name)).toHaveText('unlisted-model');
  await expect(modelCaption(frame, external.name)).toHaveText('model-small');
  await expect(modelCaption(frame, first.name)).toHaveAttribute('title', /model-large/u);
  await expect(
    frame.getByRole('main').getByText('模型 ID：model-large', { exact: true }),
  ).toBeVisible();
  await expect(button(frame, '保存更改')).toBeDisabled();
  await capture(host, info, '目录与详情使用已读友好名称');
  await expect.poll(() => diagnostics(host).length).toBe(2);
  const search = frame.getByRole('searchbox', { name: '搜索成员' });
  await search.fill('Large');
  await expect(directoryTarget(frame, first.name)).toBeVisible();
  await expect(directoryTarget(frame, second.name)).toHaveCount(0);
  await search.fill('model-small');
  await expect(directoryTarget(frame, second.name)).toBeVisible();
  await search.fill('');
  await openMember(frame, second.name);
  await expect(modelControl(frame).locator('option:checked')).toHaveText('Small');
  await expect(
    frame.getByRole('main').getByText('模型 ID：model-small', { exact: true }),
  ).toBeVisible();
  await openMember(frame, first.name);
  expect(diagnostics(host)).toHaveLength(2);
  await modelControl(frame).selectOption({ label: 'Small' });
  await expect(modelControl(frame)).toBeEnabled();
  await button(frame, '保存更改').click();
  await expect.poll(() => admin.configuration.members.get(first.id).modelId).toBe('model-small');
  await expect(modelCaption(frame, first.name)).toHaveText('Small');

  await frame.getByText('项目甲', { exact: true }).click();
  await frame.getByText(input.title, { exact: true }).click();
  await expect(
    frame.locator('.admin-detail-metadata').getByText('Large', { exact: true }),
  ).toBeVisible();
  await capture(host, info, '历史仍显示实际执行模型');
  const card = await admin.openCard(model, started);
  await expect(card.frame.locator('[data-status="accepted"]')).toBeVisible();
  await expect(card.frame.getByText('Large', { exact: true })).toBeVisible();
  await capture(card, info, '任务卡片保留执行快照');
});

test('同名模型在选项、提供方和窄目录内均可辨认，长原始 ID 不占满目录', async ({
  page,
  admin,
}, info) => {
  const prefix = 'vendor/namespace/'.repeat(5);
  const suffix = '/same-family-release'.repeat(4);
  const ids = [prefix + 'alpha' + suffix, prefix + 'beta' + suffix];
  const source = readFileSync(admin.fixtureFile, 'utf8')
    .replaceAll('model-small', ids[0])
    .replaceAll('model-large', ids[1])
    .replace("name: 'Small'", "name: '同名模型'")
    .replace("name: 'Large'", "name: '同名模型'");
  const fixturePath = join(admin.directory, 'duplicate-models.mjs');
  writeFileSync(fixturePath, source);
  const provider = admin.configuration.provider.list()[0];
  admin.configuration.provider.update(provider.id, provider.revision, {
    settings: { ...provider.settings, entryPath: fixturePath },
  });
  const first = admin.configuration.members.create(memberInput('核查甲', { modelId: ids[0] }));
  const second = admin.configuration.members.create(memberInput('核查乙', { modelId: ids[1] }));
  await page.setViewportSize({ width: 320, height: 700 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, first.name);
  await button(frame, '刷新模型').click();
  const models = modelControl(frame);
  await expect(models).toBeEnabled();
  const labels = ['同名模型 · …alpha…', '同名模型 · …beta…'];
  await expect(models.locator('option')).toHaveText(labels);
  await expect(models.locator('option:checked')).toHaveText(labels[0]);
  await expect(frame.getByText('模型 ID：' + ids[0], { exact: true })).toBeVisible();
  await button(frame, '返回目录').click();
  const firstCaption = modelCaption(frame, first.name);
  const secondCaption = modelCaption(frame, second.name);
  await expect(firstCaption).toHaveText(labels[0]);
  await expect(secondCaption).toHaveText(labels[1]);
  await expect(firstCaption).toHaveAttribute('title', '同名模型 · ' + ids[0]);
  await expect(secondCaption).toHaveAttribute('title', '同名模型 · ' + ids[1]);
  await assertFits(host);
  await capture(host, info, '320px-同名模型区别且目录紧凑');
  await openMember(frame, second.name);
  await expect(modelControl(frame)).toHaveValue(ids[1]);
  const originalId = frame.getByText('模型 ID：' + ids[1], { exact: true });
  await originalId.scrollIntoViewIfNeeded();
  await expect(originalId).toBeInViewport({ ratio: 1 });
  await assertFits(host);
  await capture(host, info, '320px-完整原始ID');
  expect(diagnostics(host)).toHaveLength(2);
  await modelControl(frame).selectOption({ label: labels[0] });
  await expect(modelControl(frame)).toBeEnabled();
  await button(frame, '保存更改').click();
  await expect.poll(() => admin.configuration.members.get(second.id).modelId).toBe(ids[0]);
  const afterSelection = diagnostics(host).length;
  await button(frame, '查看提供方').click();
  const rows = frame.locator('.teams-admin-fields__model-row');
  await rows.first().scrollIntoViewIfNeeded();
  await expect(rows.locator('.teams-admin-fields__model-name')).toHaveText(labels);
  for (const [index, id] of ids.entries()) {
    const row = rows.nth(index);
    const label = row.getByText(labels[index], { exact: true });
    const fullId = row.getByText(id, { exact: true });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport({ ratio: 1 });
    const titleBox = await label.boundingBox();
    expect((await fullId.boundingBox()).y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    await fullId.click();
    expect(await fullId.evaluate(() => window.getSelection().toString())).toBe(id);
  }
  const title = await rows.first().getByText(labels[0], { exact: true }).boundingBox();
  for (const member of [first, second]) {
    const avatar = await button(rows.first(), member.name).boundingBox();
    expect(avatar.y).toBeLessThan(title.y + title.height);
    expect(avatar.y + avatar.height).toBeGreaterThan(title.y);
  }
  await expect(rows.last().getByRole('button')).toHaveCount(0);
  expect(diagnostics(host)).toHaveLength(afterSelection);
  await assertFits(host);
  await capture(host, info, '320px-提供方模型区别');
});

test('同名推理强度在选项与冲突核对窗口都能按实际值区分', async ({ page, admin }, info) => {
  const fixturePath = join(admin.directory, 'effort-labels.mjs');
  const source = readFileSync(admin.fixtureFile, 'utf8')
    .replace("name: 'Medium'", "name: '标准'")
    .replace("name: 'High'", "name: '标准'");
  writeFileSync(fixturePath, source);
  const provider = admin.configuration.provider.list()[0];
  admin.configuration.provider.update(provider.id, provider.revision, {
    settings: { ...provider.settings, entryPath: fixturePath },
  });
  const member = admin.configuration.members.create(memberInput('推理复核员'));
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await button(frame, '刷新模型').click();
  const effort = frame.getByRole('combobox', { name: '推理强度' });
  await expect(effort.locator('option')).toHaveText([
    '沿用会话配置',
    '标准 · medium',
    '标准 · high',
  ]);
  await effort.selectOption({ label: '标准 · medium' });
  admin.configuration.members.update(member.id, member.revision, { reasoningEffort: 'high' });
  const dialog = frame.getByRole('dialog');
  await button(dialog, '核对更改').click({ timeout: 12000 });
  await expect(dialog).toContainText('推理强度：标准 · medium');
  await expect(dialog).toContainText('推理强度：标准 · high');
  await capture(host, info, '同名推理强度仍可核对');
  await button(dialog, '保留我的修改').click();
  await expect(effort).toHaveValue('choice:medium');
});

test('成员详情可定位具体提供方，诊断状态按已保存配置更新，查看保障未保存草稿', async ({
  page,
  admin,
}, info) => {
  const provider = admin.configuration.provider.create({
    name: '待检查 ACP',
    kind: 'acp',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const member = admin.configuration.members.create(
    memberInput('连接核查员', { providerId: provider.id }),
  );
  await page.setViewportSize({ width: 390, height: 700 });
  const host = await admin.open(page, { theme: 'dark' });
  const { frame } = host;
  const pane = frame.getByRole('main');
  await openMember(frame, member.name);
  await expect(pane.getByText('尚未检测', { exact: true })).toBeVisible();
  await expect(button(frame, '查看提供方')).toBeVisible();
  await assertFits(host);
  await capture(host, info, '未检测状态可见');
  await field(frame, '职责指令').fill('保留诊断前草稿');
  await button(frame, '查看提供方').click();
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await button(dialog, '继续编辑').click();
  await expect(field(frame, '职责指令')).toHaveValue('保留诊断前草稿');
  expect(diagnostics(host)).toHaveLength(0);
  await capture(host, info, '查看提供方前保留草稿');
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.members.get(member.id).instructions)
    .toBe('保留诊断前草稿');
  await button(frame, '查看提供方').click();
  await expect(field(frame, '名称')).toHaveValue(provider.name);
  expect(diagnostics(host)).toHaveLength(0);
  await button(frame, '测试连接').click();
  await expect(frame.getByRole('status').getByText('已连接', { exact: true })).toBeVisible();
  await frame.getByRole('tab', { name: '成员' }).click();
  await openMember(frame, member.name);
  await expect(pane.getByText('已连接', { exact: true })).toBeVisible();
  await capture(host, info, '成员详情显示已连接');
  await button(frame, '查看提供方').click();
  await field(frame, '启动程序').fill(join(admin.directory, 'missing-provider.exe'));
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.provider.get(provider.id).settings.entryPath)
    .toContain('missing-provider.exe');
  await frame.getByRole('tab', { name: '成员' }).click();
  await openMember(frame, member.name);
  await expect(pane.getByText('尚未检测', { exact: true })).toBeVisible();
  await button(frame, '查看提供方').click();
  await button(frame, '测试连接').click();
  await expect(frame.getByRole('status').getByText('连接失败', { exact: true })).toBeVisible();
  await frame.getByRole('tab', { name: '成员' }).click();
  await openMember(frame, member.name);
  await expect(pane.getByText('连接失败', { exact: true })).toBeVisible();
  await expect(button(frame, '查看提供方')).toBeVisible();
  expect(diagnostics(host)).toHaveLength(2);
  await assertFits(host);
  await capture(host, info, '成员详情显示连接失败并可进入诊断');
});
