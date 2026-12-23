import { test as base, expect } from '@playwright/test';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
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

function channel(group, name, models) {
  return {
    group,
    name,
    options: models.map(([id, name]) => ({ value: JSON.stringify([group, id]), name })),
  };
}

const gateway = channel('research-gateway', 'research-gateway', [
  ['deepseek-v4-flash', 'DeepSeek V4 Flash'],
  ['deepseek-v4-pro', 'DeepSeek V4 Pro'],
  ['deepseek-v4-plus', 'DeepSeek V4 Plus'],
]);
const official = channel('deepseek-official', 'DeepSeek API', [
  ['deepseek-v4-flash', 'DeepSeek V4 Flash'],
  ['deepseek-v4-pro', 'DeepSeek V4 Pro'],
]);
const allChannels = [gateway, official];

function maintenanceFixture(admin) {
  const entryPath = join(admin.directory, 'provider-maintenance-agent.mjs');
  copyFileSync(
    new URL('../../tests/fixtures/provider-maintenance-agent.mjs', import.meta.url),
    entryPath,
  );
  const scenarioPath = join(admin.directory, 'provider-maintenance-scenario.json');
  const tracePath = join(admin.directory, 'provider-maintenance-trace.ndjson');

  function scenario(groups = allChannels, offline = false) {
    writeFileSync(scenarioPath, JSON.stringify({ groups, offline }));
  }

  function trace() {
    if (!existsSync(tracePath)) {
      return [];
    }

    return readFileSync(tracePath, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  }

  const provider = admin.configuration.provider.get('deepseek-harness');
  admin.configuration.provider.update(provider.id, provider.revision, {
    settings: { ...provider.settings, entryPath },
  });
  scenario();

  return { scenario, trace };
}

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function providerStatus(frame) {
  return frame
    .getByRole('main')
    .locator('.teams-admin-fields__service .teams-admin-fields__diagnostic-state');
}

function diagnostics(host) {
  return host.operations
    .map(({ args }) => args.command.action)
    .filter((action) => ['maintainProvider', 'discoverOptions', 'testConnection'].includes(action));
}

async function openMember(host, member) {
  await host.frame.getByRole('tab', { name: '成员' }).click();
  await host.frame.locator('.admin-directory-target').filter({ hasText: member.name }).click();
  await expect(
    host.frame.getByRole('main').getByRole('heading', { name: member.name }),
  ).toBeVisible();
}

async function openProvider(host) {
  await button(host.frame, '查看提供方').click();
  await expect(host.frame.getByRole('heading', { name: '服务状态' })).toBeVisible();
}

async function expectCatalog(host, partial = false) {
  for (const { name, options } of allChannels) {
    const group = host.frame.getByRole('region', { name, exact: true });
    const rows = group.locator('.teams-admin-fields__model-row');
    await expect(group.getByRole('heading', { name })).toBeVisible();
    await expect(rows).toHaveCount(options.length);
    await expect(group.getByText(`${options.length} 个模型`, { exact: true })).toBeVisible();
    for (const option of options) {
      const row = rows.filter({
        has: host.frame.getByText(option.name, { exact: true }),
      });
      await expect(row).toHaveCount(1);
      await expect(row.getByText('待确认', { exact: true })).toHaveCount(
        partial && name === official.name ? 1 : 0,
      );
    }
  }
  await expect(host.frame.locator('.teams-admin-fields__model-row')).toHaveCount(5);
}

async function expectMember(host, member) {
  await openMember(host, member);
  await expect(host.frame.getByRole('combobox', { name: '模型', exact: true })).toHaveValue(
    member.modelId,
  );
  await expect(host.frame.getByRole('combobox', { name: '推理强度', exact: true })).toHaveValue(
    `choice:${member.reasoningEffort}`,
  );
  await expect(button(host.frame, '保存更改')).toBeDisabled();
}

test('提供方首次进入自动读取，部分刷新保留历史模型并跨页面恢复', async ({ page, admin }, info) => {
  const fixture = maintenanceFixture(admin);
  const { members } = admin.configuration;
  const existing = members.create(
    memberInput('API 渠道复核员', {
      modelId: official.options[1].value,
      reasoningEffort: 'max',
    }),
  );
  const other = members.create(
    memberInput('自定义渠道复核员', {
      modelId: gateway.options[0].value,
      reasoningEffort: 'high',
    }),
  );
  await page.setViewportSize({ width: 1000, height: 850 });
  const host = await admin.open(page);
  await expectMember(host, other);
  await expectMember(host, existing);
  await expect(host.frame.getByRole('main').getByText('尚未检测', { exact: true })).toBeVisible();
  expect(diagnostics(host)).toEqual([]);
  expect(fixture.trace()).toEqual([]);

  await openProvider(host);
  await expect(providerStatus(host.frame)).toHaveText('最近可用');
  await expectCatalog(host);
  const completeTime = host.frame.getByText(/上次完整更新/u).locator('time');
  await expect(completeTime).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/u);
  const completedAt = await completeTime.getAttribute('datetime');
  expect(diagnostics(host)).toEqual(['maintainProvider']);
  expect(fixture.trace().map(({ method }) => method)).toEqual([
    'initialize',
    'session/new',
    'session/close',
  ]);
  await host.frame.getByRole('heading', { name: '可用模型' }).scrollIntoViewIfNeeded();
  await capture(host, info, '明亮主题-首次自动读取两个渠道五个模型');

  fixture.scenario([gateway]);
  await button(host.frame, '刷新模型').click();
  await expect(providerStatus(host.frame)).toHaveText('部分可用');
  await expectCatalog(host, true);
  await expect(host.frame.getByText(/本次获取\s*3\s*个模型/u)).toBeVisible();
  await expect(host.frame.getByText(/2\s*个待确认/u)).toBeVisible();
  await expect(completeTime).toHaveAttribute('datetime', completedAt);
  await capture(host, info, '部分刷新-API 渠道两款模型待确认');
  expect(members.get(existing.id)).toEqual(existing);
  expect(members.get(other.id)).toEqual(other);

  const partialTrace = fixture.trace();
  expect(partialTrace.filter(({ method }) => method === 'session/new')).toHaveLength(2);
  await host.page.close();
  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 390, height: 760 });
  const reopened = await admin.open(reopenedPage, { theme: 'dark' });
  await expectMember(reopened, existing);
  await openProvider(reopened);
  await expect(providerStatus(reopened.frame)).toHaveText('部分可用');
  await expectCatalog(reopened, true);
  const reopenedCompleteTime = reopened.frame.getByText(/上次完整更新/u).locator('time');
  await expect(reopenedCompleteTime).toHaveAttribute('datetime', completedAt);
  expect(diagnostics(reopened)).toEqual([]);
  expect(fixture.trace()).toEqual(partialTrace);
  await assertFits(reopened);
  await capture(reopened, info, '暗色窄窗-重开恢复服务状态与缓存');
  const missing = reopened.frame.getByRole('region', { name: official.name });
  await missing.scrollIntoViewIfNeeded();
  await capture(reopened, info, '暗色窄窗-缓存中API 渠道仍待确认');

  fixture.scenario(allChannels, true);
  await button(reopened.frame, '重新检测').click();
  await expect(providerStatus(reopened.frame)).toHaveText('连接失败');
  await expectCatalog(reopened, true);
  await capture(reopened, info, '重新检测失败仍保留上次目录');
  await button(reopened.frame, '刷新模型').click();
  await expect(reopened.frame.getByText('本次刷新未取得结果，保留上次读取结果。')).toBeVisible();
  await expectCatalog(reopened, true);
  await expect(reopenedCompleteTime).toHaveAttribute('datetime', completedAt);
  await capture(reopened, info, '刷新失败保留缓存及上次完整更新时间');

  fixture.scenario();
  await button(reopened.frame, '刷新模型').click();
  await expect(providerStatus(reopened.frame)).toHaveText('最近可用');
  await expectCatalog(reopened);
  await expect(reopenedCompleteTime).not.toHaveAttribute('datetime', completedAt);
  await missing.scrollIntoViewIfNeeded();
  await capture(reopened, info, '暗色窄窗-完整刷新恢复两款待确认模型');
  await expectMember(reopened, existing);
  expect(members.get(existing.id)).toEqual(existing);
  expect(members.get(other.id)).toEqual(other);
  expect(diagnostics(reopened)).toEqual(['testConnection', 'discoverOptions', 'discoverOptions']);
  expect(fixture.trace().filter(({ method }) => method === 'session/prompt')).toHaveLength(0);
});

test('同一渠道更新后移除无引用旧模型，保留有关联成员的下架模型并支持切换', async ({
  page,
  admin,
}, info) => {
  const fixture = maintenanceFixture(admin);
  const { members } = admin.configuration;
  const latest = channel('deepseek-official', 'DeepSeek API', [
    ['deepseek-flash', 'DeepSeek Flash'],
    ['deepseek-v4-pro', 'DeepSeek V4 Pro'],
  ]);
  const old = channel('deepseek-official', 'DeepSeek API', [
    ['deepseek-v4-flash', 'deepseek-v4-flash'],
    ['deepseek-v3', 'DeepSeek V3'],
  ]);
  const initial = { ...latest, options: [...old.options, ...latest.options] };
  const [unused, referenced] = old.options;
  const member = members.create(
    memberInput('旧模型复核员', {
      modelId: referenced.value,
      reasoningEffort: 'high',
    }),
  );
  fixture.scenario([gateway, initial]);

  await page.setViewportSize({ width: 1000, height: 850 });
  const host = await admin.open(page);
  await openMember(host, member);
  await openProvider(host);

  const groupFor = (frame) => frame.getByRole('region', { name: latest.name, exact: true });
  const rowsFor = (frame) => groupFor(frame).locator('.teams-admin-fields__model-row');
  const rowFor = (frame, name) =>
    rowsFor(frame).filter({ has: frame.getByText(name, { exact: true }) });
  const assertUpdatedList = async (frame) => {
    await expect(rowsFor(frame)).toHaveCount(3);
    await expect(groupFor(frame).getByText('2 个模型', { exact: true })).toBeVisible();
    await expect(rowFor(frame, unused.name)).toHaveCount(0);
    const retained = rowFor(frame, referenced.name);
    await expect(retained.getByText('模型已不可用', { exact: true })).toBeVisible();
    await expect(button(retained, member.name)).toBeVisible();
    for (const { name } of latest.options) {
      await expect(rowFor(frame, name)).toBeVisible();
    }
    await expect(frame.getByText('1 个模型已不可用', { exact: true })).toBeVisible();
    await expect(frame.getByText(/个待确认/u)).toHaveCount(0);
  };

  await expect(rowsFor(host.frame)).toHaveCount(4);
  await expect(groupFor(host.frame).getByText('4 个模型', { exact: true })).toBeVisible();
  await expect(providerStatus(host.frame)).toHaveText('最近可用');
  const completeTime = host.frame.getByText(/上次完整更新/u).locator('time');
  const before = await completeTime.getAttribute('datetime');

  fixture.scenario([gateway, latest]);
  await button(host.frame, '刷新模型').click();
  await assertUpdatedList(host.frame);
  await expect(host.frame.getByText('本次获取 5 个模型', { exact: true })).toBeVisible();
  await expect(providerStatus(host.frame)).toHaveText('最近可用');
  await expect(completeTime).not.toHaveAttribute('datetime', before);
  const updatedAt = await completeTime.getAttribute('datetime');
  await groupFor(host.frame).scrollIntoViewIfNeeded();
  await capture(host, info, '明亮主题-渠道只计两款可用模型并保留下架成员引用');

  await host.page.close();
  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 390, height: 760 });
  const reopened = await admin.open(reopenedPage, { theme: 'dark' });
  const { frame } = reopened;
  await openMember(reopened, member);
  const editor = frame.getByRole('main');
  const models = editor.getByRole('combobox', { name: '模型', exact: true });
  const effort = editor.getByRole('combobox', { name: '推理强度', exact: true });
  await expect(models).toHaveValue(referenced.value);
  await expect(models).toBeEnabled();
  await expect(models).toHaveAccessibleDescription('模型已不可用，请重新选择模型。');
  await expect(models.locator('option:checked')).toBeDisabled();
  await expect(effort).toHaveValue('choice:high');
  await expect(effort).toBeDisabled();
  expect(members.get(member.id)).toEqual(member);
  await capture(reopened, info, '暗色窄窗-下架成员原模型保留且可切换');
  await button(frame, '返回目录').click();
  await expect(
    frame
      .locator('.admin-directory-target')
      .filter({ hasText: member.name })
      .getByText('模型已不可用', { exact: true }),
  ).toBeVisible();
  await openMember(reopened, member);

  await openProvider(reopened);
  await assertUpdatedList(frame);
  fixture.scenario([gateway, latest], true);
  await button(frame, '刷新模型').click();
  await expect(frame.getByText('本次刷新未取得结果，保留上次读取结果。')).toBeVisible();
  await expect(frame.getByText('上次获取 5 个模型', { exact: true })).toBeVisible();
  await assertUpdatedList(frame);
  await expect(frame.getByText(/上次完整更新/u).locator('time')).toHaveAttribute(
    'datetime',
    updatedAt,
  );
  await groupFor(frame).scrollIntoViewIfNeeded();
  await assertFits(reopened);
  await capture(reopened, info, '暗色窄窗-刷新失败保持最后完整目录');

  fixture.scenario([gateway, latest]);
  await button(rowFor(frame, referenced.name), member.name).click();
  await expect(models).toHaveAccessibleDescription('模型已不可用，请重新选择模型。');
  await button(frame, '成员更多操作').click();
  await frame.getByRole('menuitem', { name: '复制成员' }).click();
  await editor.getByRole('textbox', { name: '职位名称' }).fill('旧模型成员副本');
  const save = button(frame, '保存更改');
  await expect(save).toBeDisabled();
  await expect(models.locator('option:not(:disabled)')).toHaveCount(5);
  await expect(models.locator(`option[value='${unused.value}']`)).toHaveCount(0);
  await expect(models.locator(`option[value='${referenced.value}']:not(:disabled)`)).toHaveCount(0);
  await capture(reopened, info, '复制成员不能把下架模型保存为新配置');
  await button(frame, '取消').click();
  await openMember(reopened, member);
  await models.selectOption(latest.options[0].value);
  await expect(effort).toBeEnabled();
  await save.click();
  await expect.poll(() => members.get(member.id).modelId).toBe(latest.options[0].value);
  await expect(models).not.toHaveAccessibleDescription(/模型已不可用/u);
  await openProvider(reopened);
  await expect(rowsFor(frame)).toHaveCount(2);
  await expect(groupFor(frame).getByText('2 个模型', { exact: true })).toBeVisible();
  await expect(rowFor(frame, referenced.name)).toHaveCount(0);
  await expect(frame.getByText(/模型已不可用/u)).toHaveCount(0);
  await capture(reopened, info, '成员切换后已无引用的下架模型不再显示');
  await frame.getByRole('tab', { name: '成员' }).click();
  await button(frame, '添加成员').click();
  await expect(models.locator('option:not(:disabled)')).toHaveCount(5);
  await expect(models.locator(`option[value='${unused.value}']`)).toHaveCount(0);
  await expect(models.locator(`option[value='${referenced.value}']`)).toHaveCount(0);
  expect(fixture.trace().filter(({ method }) => method === 'session/prompt')).toHaveLength(0);
});

test('首次目录读取仍可识别同渠道的未记录旧成员模型', async ({ page, admin }, info) => {
  const fixture = maintenanceFixture(admin);
  const missingId = JSON.stringify(['deepseek-official', 'removed-before-first-read']);
  const unseenId = JSON.stringify(['unknown-channel', 'unknown-model']);
  const missing = admin.configuration.members.create(
    memberInput('未记录旧模型', { modelId: missingId }),
  );
  const unseen = admin.configuration.members.create(
    memberInput('尚未确认渠道', { modelId: unseenId }),
  );

  const host = await admin.open(page);
  const { frame } = host;
  const editor = frame.getByRole('main');
  await openMember(host, missing);
  await expect(editor.getByText(/模型已不可用/u)).toHaveCount(0);
  await openProvider(host);
  const group = frame.getByRole('region', { name: 'DeepSeek API', exact: true });
  const rows = group.locator('.teams-admin-fields__model-row');
  await expect(rows).toHaveCount(3);
  await expect(group.getByText('2 个模型', { exact: true })).toBeVisible();
  const retained = rows.filter({ hasText: 'removed-before-first-read' });
  await expect(retained.getByText('模型已不可用', { exact: true })).toBeVisible();
  await expect(button(retained, missing.name)).toBeVisible();
  await expect(frame.getByRole('region', { name: 'unknown-channel', exact: true })).toHaveCount(0);
  await capture(host, info, '首次发现包含未记录但被成员引用的下架模型');
  await button(retained, missing.name).click();
  await expect(
    editor.getByRole('combobox', { name: '模型', exact: true }),
  ).toHaveAccessibleDescription('模型已不可用，请重新选择模型。');
  await openMember(host, unseen);
  await expect(editor.getByText(/模型已不可用/u)).toHaveCount(0);
  await expect(editor.getByRole('combobox', { name: '模型', exact: true })).toHaveValue(unseenId);
  expect(fixture.trace().filter(({ method }) => method === 'session/prompt')).toHaveLength(0);
});

test('真实任务成功或失联更新提供方状态，失败后仍保留可用模型目录', async ({
  page,
  admin,
}, info) => {
  const fixture = maintenanceFixture(admin);
  const member = admin.configuration.members.create(
    memberInput('任务维护复核员', {
      modelId: official.options[0].value,
      reasoningEffort: 'high',
    }),
  );
  const host = await admin.open(page);
  await openMember(host, member);
  await openProvider(host);
  await expect(providerStatus(host.frame)).toHaveText('最近可用');
  await expectCatalog(host);
  const lastTask = host.frame
    .locator('.teams-admin-fields__service-times > span')
    .filter({ hasText: '最近成功执行' });
  await expect(lastTask).toHaveText(/暂无/u);

  fixture.scenario(allChannels, true);
  await button(host.frame, '重新检测').click();
  await expect(providerStatus(host.frame)).toHaveText('连接失败');
  await expectCatalog(host);

  fixture.scenario();
  await admin.delegate(member.id, admin.project, 'successful-maintenance', 'accept', {
    title: '真实任务恢复服务状态',
  });
  await host.frame
    .locator('html')
    .evaluate((node) => node.ownerDocument.defaultView.dispatchEvent(new Event('focus')));
  await expect(providerStatus(host.frame)).toHaveText('最近可用');
  const lastSuccess = lastTask.locator('time');
  await expect(lastSuccess).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/u);
  const succeededAt = await lastSuccess.getAttribute('datetime');
  await expectCatalog(host);
  await capture(host, info, '真实任务完成后自动更新最近成功执行时间');

  fixture.scenario(allChannels, true);
  const { connection, metadata } = await admin.model();
  const started = await connection.invoke(
    'team_start',
    request(member.id, 'failed-maintenance'),
    metadata,
  );
  const result = await connection.invoke(
    'team_wait',
    { taskId: started.structuredContent.taskId },
    metadata,
  );
  expect(result.structuredContent.status).toBe('failed');
  await host.frame
    .locator('html')
    .evaluate((node) => node.ownerDocument.defaultView.dispatchEvent(new Event('focus')));
  await expect(providerStatus(host.frame)).toHaveText('连接失败');
  await expect(lastSuccess).toHaveAttribute('datetime', succeededAt);
  await expectCatalog(host);
  await capture(host, info, '真实任务失联保留上次成功时间与目录');
  await expectMember(host, member);
  await expect(host.frame.getByRole('main').getByText('连接失败', { exact: true })).toBeVisible();
  expect(admin.configuration.members.get(member.id)).toEqual(member);
  expect(diagnostics(host)).toEqual(['maintainProvider', 'testConnection']);
  expect(
    fixture.trace().filter(({ method, diagnostic }) => method === 'session/prompt' && !diagnostic),
  ).toHaveLength(1);
});
