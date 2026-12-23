import { test as base, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { memberInput } from '../../tests/support/member.mjs';
import { createConfigurationStore } from '../../src/storage/configuration/store.ts';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

const test = base.extend({
  admin: async ({ context }, use, info) => {
    const admin = await setupAdmin(context);
    try {
      await use(admin);
    } finally {
      await admin.close(info);
    }
  },
});

const gateway = JSON.stringify(['research-gateway', 'deepseek-flash']);
const official = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const retired = JSON.stringify(['deepseek-account', 'deepseek-flash']);
const modelName = 'DeepSeek-V4.1-Flash';
const gatewayLabel = modelName + ' · research-gateway';
const officialLabel = modelName + ' · DeepSeek API';

function modelFixture(admin) {
  const entryPath = join(admin.directory, 'deepseek-model-agent.mjs');
  const source = readFileSync(admin.fixtureFile, 'utf8')
    .replace(
      "{ value: 'model-small', name: 'Small' },",
      "{ value: 'model-small', name: 'Small' },\n" +
        '{ value: ' +
        JSON.stringify(retired) +
        ', name: ' +
        JSON.stringify(modelName) +
        ' },',
    )
    .replaceAll("'model-small'", JSON.stringify(gateway))
    .replaceAll("'model-large'", JSON.stringify(official))
    .replace("name: 'Small'", 'name: ' + JSON.stringify(modelName))
    .replace("name: 'Large'", 'name: ' + JSON.stringify(modelName))
    .replace(
      'const message = JSON.parse(line);',
      'const message = JSON.parse(line);\n  appendFileSync(' +
        JSON.stringify(admin.trace) +
        ', JSON.stringify(message) + "\\n");',
    );
  writeFileSync(entryPath, source);
  const provider = admin.configuration.provider.get('deepseek-harness');
  admin.configuration.provider.update(provider.id, provider.revision, {
    settings: { ...provider.settings, entryPath },
  });
}

function trace(admin) {
  return readFileSync(admin.trace, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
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

function modelControl(frame) {
  return frame.getByRole('combobox', { name: '模型', exact: true });
}

function effortControl(frame) {
  return frame.getByRole('combobox', { name: '推理强度', exact: true });
}

function diagnostics(host) {
  return host.operations.filter(({ args }) =>
    ['discoverOptions', 'testConnection'].includes(args.command.action),
  );
}

async function expectChannel(frame, channel) {
  const pane = frame.getByRole('main');
  await expect(pane.getByText('渠道', { exact: true })).toBeVisible();
  await expect(pane.getByText(channel, { exact: true })).toBeVisible();
}

test('旧渠道成员需要明确重选模型，可以停用，刷新不会自动切换模型', async ({
  page,
  admin,
}, info) => {
  modelFixture(admin);
  const { members } = admin.configuration;
  const recovery = members.create(memberInput('待重选成员', { modelId: official }));
  const inactive = members.create(memberInput('待停用成员', { modelId: official }));
  const database = new DatabaseSync(join(admin.directory, 'bindings.sqlite'));
  try {
    database
      .prepare('UPDATE members SET model_id = ? WHERE id IN (?, ?)')
      .run(retired, recovery.id, inactive.id);
  } finally {
    database.close();
  }
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, recovery.name);
  const pane = frame.getByRole('main');
  const model = modelControl(frame);
  const save = button(frame, '保存更改');
  await expect(modelCaption(frame, recovery.name)).toHaveText('deepseek-flash · 原渠道已停用');
  await expectChannel(frame, '原渠道已停用');
  await expect(pane.getByText('原渠道已停用，请重新选择模型。')).toBeVisible();
  await expect(model).toHaveValue(retired);
  await expect(save).toBeDisabled();
  expect(diagnostics(host)).toHaveLength(0);
  await capture(host, info, '旧配置失效且等待重选');

  await button(frame, '刷新模型').click();
  await expect(model).toBeEnabled();
  await expect(model.locator('option:not(:disabled)')).toHaveText([gatewayLabel, officialLabel]);
  await expect(model).toHaveValue(retired);
  await expect(model.locator('option:checked')).toBeDisabled();
  await pane.getByRole('textbox', { name: '职责指令' }).fill('待保存职责');
  await expect(save).toBeDisabled();
  expect(members.get(recovery.id).modelId).toBe(retired);
  expect(diagnostics(host).map(({ args }) => args.command.modelId)).toEqual([undefined]);

  await model.selectOption({ label: officialLabel });
  await expect(save).toBeEnabled();
  await expectChannel(frame, 'DeepSeek API');
  await expect(pane.getByText('原渠道已停用，请重新选择模型。')).toHaveCount(0);
  await save.click();
  await expect.poll(() => members.get(recovery.id).modelId).toBe(official);
  await expect(save).toBeDisabled();
  expect(diagnostics(host).map(({ args }) => args.command.modelId)).toEqual([undefined, official]);
  await capture(host, info, '成员自主选择并保存 API 模型');

  await button(frame, '查看提供方').click();
  await expect(frame.getByRole('region', { name: 'DeepSeek API', exact: true })).toBeVisible();
  await expect(frame.getByRole('region', { name: '原渠道已停用', exact: true })).toHaveCount(0);
  await expect(frame.locator('.teams-admin-fields__model-row')).toHaveCount(2);
  await frame.getByRole('tab', { name: '成员' }).click();
  await openMember(frame, inactive.name);
  await button(frame, '成员更多操作').click();
  await frame.getByRole('menuitem', { name: '停用成员', exact: true }).click();
  await button(frame.getByRole('dialog'), '停用成员').click();
  await expect.poll(() => members.get(inactive.id).enabled).toBe(false);
  expect(members.get(inactive.id).modelId).toBe(retired);
  await capture(host, info, '旧渠道成员停用后保留原模型');
});

test('DSH 成员首次显示历史模型名与渠道，原始 ID 仅展开后可复制，刷新前不启动诊断', async ({
  page,
  admin,
}, info) => {
  modelFixture(admin);
  const { members } = admin.configuration;
  const known = members.create(
    memberInput('已有记录成员', { modelId: gateway, reasoningEffort: 'high' }),
  );
  const newGateway = members.create(memberInput('未执行成员', { modelId: gateway }));
  const newOfficial = members.create(
    memberInput('API 渠道成员', { modelId: official, reasoningEffort: 'max' }),
  );
  await admin.delegate(known.id, admin.project, 'historical-dsh-model', 'accept', {
    title: '已执行模型记录',
  });
  await expect.poll(() => trace(admin).at(-1)?.method).toBe('session/close');
  const initialTrace = readFileSync(admin.trace, 'utf8');
  expect(trace(admin).filter(({ method }) => method === 'session/prompt')).toHaveLength(1);
  const host = await admin.open(page);
  const { frame } = host;
  const pane = frame.getByRole('main');
  await openMember(frame, known.name);
  await expect(modelCaption(frame, known.name)).toHaveText(modelName);
  await expect(modelCaption(frame, newGateway.name)).toHaveText(
    'deepseek-flash · research-gateway',
  );
  await expect(modelCaption(frame, newOfficial.name)).toHaveText('deepseek-flash · DeepSeek API');
  await expect(modelCaption(frame, known.name)).toHaveAttribute('title', gatewayLabel);
  const model = modelControl(frame);
  await expect(model).toHaveValue(gateway);
  await expect(model).toBeDisabled();
  await expect(model.locator('option:checked')).toHaveText(modelName);
  await expect(effortControl(frame).locator('option:checked')).toHaveText('High');
  await expectChannel(frame, 'research-gateway');
  await page.setViewportSize({ width: 1154, height: 800 });
  await page.evaluate(() => window.teamsHost.theme('dark'));
  const provider = pane.getByRole('combobox', { name: '提供方', exact: true });
  await expect(provider).toBeDisabled();
  await expect(pane.getByText('已有会话或任务记录，无法更换提供方。')).toBeVisible();
  const field = await provider.boundingBox();
  for (const text of ['渠道', 'research-gateway']) {
    const box = await pane.getByText(text, { exact: true }).boundingBox();
    expect(box.x).toBeGreaterThan(field.x + field.width);
    expect(Math.abs(box.y + box.height / 2 - (field.y + field.height / 2))).toBeLessThan(1);
  }
  await capture(host, info, '双栏渠道与提供方控件对齐，说明文字独占第二行');
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.evaluate(() => window.teamsHost.theme('light'));
  const advanced = pane.getByText('高级详情', { exact: true });
  const raw = pane.getByText(gateway, { exact: true });
  await expect(advanced).toBeVisible();
  await expect(raw).toBeHidden();
  await expect(model).not.toHaveAccessibleDescription(/\["research-gateway",/u);
  await capture(host, info, '已执行模型名、渠道和强度');
  await advanced.click();
  await expect(raw).toBeVisible();
  await expect(raw).toHaveText(gateway);
  await expect(pane.getByText('模型 ID：' + gateway, { exact: true })).toBeVisible();
  await raw.click();
  expect(await raw.evaluate((node) => node.ownerDocument.getSelection().toString())).toBe(gateway);
  await page.keyboard.press('ControlOrMeta+c');
  const search = frame.getByRole('searchbox', { name: '搜索成员' });
  await search.focus();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(search).toHaveValue(gateway);
  await search.fill('');
  await search.fill('DeepSeek API');
  await expect(directoryTarget(frame, newGateway.name)).toHaveCount(0);
  await expect(modelCaption(frame, newOfficial.name)).toHaveText('deepseek-flash · DeepSeek API');
  await search.fill('');
  await expect(modelCaption(frame, newGateway.name)).toHaveText(
    'deepseek-flash · research-gateway',
  );
  await capture(host, info, '展开高级详情并复制完整双元组模型 ID');
  await advanced.click();
  await expect(raw).toBeHidden();

  await openMember(frame, newGateway.name);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'research-gateway');
  await openMember(frame, newOfficial.name);
  await expect(model).toHaveValue(official);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'DeepSeek API');
  await expect(effortControl(frame).locator('option:checked')).toHaveText('Max');
  await capture(host, info, '未执行模型显示模型片段与 API 渠道');

  const other = await admin.open(await admin.newPage(), { root: admin.other });
  await openMember(other.frame, known.name);
  await expect(modelControl(other.frame).locator('option:checked')).toHaveText('deepseek-flash');
  expect(diagnostics(host)).toHaveLength(0);
  expect(diagnostics(other)).toHaveLength(0);
  expect(readFileSync(admin.trace, 'utf8')).toBe(initialTrace);
});

test('同渠道成员保留简洁模型名，部分目录下的同名异渠道成员仍可辨认', async ({
  page,
  admin,
}, info) => {
  const { members } = admin.configuration;
  const first = members.create(memberInput('成员甲', { modelId: gateway }));
  const second = members.create(memberInput('成员乙', { modelId: gateway }));
  const host = await admin.open(page);
  await expect(modelCaption(host.frame, first.name)).toHaveText('deepseek-flash');
  await expect(modelCaption(host.frame, second.name)).toHaveText('deepseek-flash');
  expect(diagnostics(host)).toHaveLength(0);

  const third = members.create(memberInput('成员丙', { modelId: official }));
  const store = createConfigurationStore(admin.directory);
  const provider = store.getProvider(first.providerId);
  const at = Date.now();
  for (const [index, values] of [[gateway, official], [gateway]].entries()) {
    store.recordProbe(provider, {
      at: at + index,
      status: 'ready',
      discovery: true,
      options: [
        {
          id: 'model',
          currentValue: gateway,
          choices: values.map((value) => ({ value, name: modelName })),
        },
      ],
    });
  }

  const reopened = await admin.open(await admin.newPage());
  await expect(modelCaption(reopened.frame, first.name)).toHaveText(gatewayLabel);
  await expect(modelCaption(reopened.frame, second.name)).toHaveText(gatewayLabel);
  await expect(modelCaption(reopened.frame, third.name)).toHaveText(officialLabel);
  const search = reopened.frame.getByRole('searchbox', { name: '搜索成员' });
  await search.fill(third.name);
  await expect(directoryTarget(reopened.frame, first.name)).toHaveCount(0);
  await expect(modelCaption(reopened.frame, third.name)).toHaveText(officialLabel);
  await search.fill('');
  await capture(reopened, info, '部分目录同名模型保留渠道区分');
  expect(diagnostics(reopened)).toHaveLength(0);
  expect(admin.traceExists()).toBe(false);
});

test('同渠道同名不同 ID 的成员在完整目录和历史目录中保持区分，筛选不改变标签', async ({
  page,
  admin,
}, info) => {
  const preview = JSON.stringify(['research-gateway', 'deepseek-flash-preview']);
  const { members } = admin.configuration;
  const first = members.create(memberInput('正式模型成员', { modelId: gateway }));
  const second = members.create(memberInput('预览模型成员', { modelId: preview }));
  const third = members.create(memberInput('同正式模型成员', { modelId: gateway }));
  const store = createConfigurationStore(admin.directory);
  const provider = store.getProvider(first.providerId);
  const at = Date.now();
  const record = (values, offset) =>
    store.recordProbe(provider, {
      at: at + offset,
      status: 'ready',
      discovery: true,
      options: [
        {
          id: 'model',
          currentValue: values[0] ?? '',
          choices: values.map((value) => ({ value, name: modelName })),
        },
      ],
    });
  record([gateway, preview], 0);
  const host = await admin.open(page);
  const expected = [gatewayLabel + ' · deepseek-flash', gatewayLabel + ' · deepseek-flash-preview'];
  await expect(modelCaption(host.frame, first.name)).toHaveText(expected[0]);
  await expect(modelCaption(host.frame, second.name)).toHaveText(expected[1]);
  await openMember(host.frame, second.name);
  await expect(modelControl(host.frame).locator('option:checked')).toHaveText(expected[1]);
  await capture(host, info, '完整目录的同渠道模型');

  record([], 1);
  const reopened = await admin.open(await admin.newPage());
  await expect(modelCaption(reopened.frame, first.name)).toHaveText(expected[0]);
  await expect(modelCaption(reopened.frame, second.name)).toHaveText(expected[1]);
  await expect(modelCaption(reopened.frame, third.name)).toHaveText(expected[0]);
  const search = reopened.frame.getByRole('searchbox', { name: '搜索成员' });
  await search.fill('deepseek-flash-preview');
  await expect(directoryTarget(reopened.frame, first.name)).toHaveCount(0);
  await expect(directoryTarget(reopened.frame, third.name)).toHaveCount(0);
  await expect(modelCaption(reopened.frame, second.name)).toHaveText(expected[1]);
  await search.fill('');
  await capture(reopened, info, '历史目录保持同渠道模型区分');
  expect(diagnostics(host)).toHaveLength(0);
  expect(diagnostics(reopened)).toHaveLength(0);
  expect(admin.traceExists()).toBe(false);
});

test('DSH 同名模型按渠道区分，刷新与保存后保留名称及原始 ID，窄窗重开仍可辨认', async ({
  page,
  admin,
}, info) => {
  modelFixture(admin);
  const { members } = admin.configuration;
  const first = members.create(
    memberInput('自定义渠道成员', { modelId: gateway, reasoningEffort: 'high' }),
  );
  const second = members.create(memberInput('API 渠道成员', { modelId: official }));
  await page.setViewportSize({ width: 1000, height: 700 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, first.name);
  const model = modelControl(frame);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'research-gateway');
  expect(diagnostics(host)).toHaveLength(0);
  expect(admin.traceExists()).toBe(false);
  await button(frame, '刷新模型').click();
  await expect(model).toBeEnabled();
  await expect(model.locator('option')).toHaveText([gatewayLabel, officialLabel]);
  await expect(model.locator('option:checked')).toHaveText(gatewayLabel);
  await expect(modelCaption(frame, first.name)).toHaveText(gatewayLabel);
  await expect(modelCaption(frame, second.name)).toHaveText(officialLabel);
  await expect(button(frame, '保存更改')).toBeDisabled();
  expect(diagnostics(host).map(({ args }) => args.command.modelId)).toEqual([undefined]);
  await capture(host, info, '两个同名模型按渠道区分');

  await model.selectOption({ label: officialLabel });
  await expect(effortControl(frame)).toBeEnabled();
  await expect(model).toHaveValue(official);
  await expect(model.locator('option:checked')).toHaveText(officialLabel);
  await expectChannel(frame, 'DeepSeek API');
  await effortControl(frame).selectOption({ label: 'Max' });
  await button(frame, '保存更改').click();
  await expect
    .poll(() => members.get(first.id))
    .toMatchObject({
      modelId: official,
      reasoningEffort: 'max',
    });
  await expect(modelCaption(frame, first.name)).toHaveText(officialLabel);
  expect(diagnostics(host).map(({ args }) => args.command.modelId)).toEqual([undefined, official]);
  await button(frame, '查看提供方').click();
  const rows = frame.locator('.teams-admin-fields__model-row');
  await expect(rows.locator('.teams-admin-fields__model-name')).toHaveText([modelName, modelName]);
  for (const channel of ['DeepSeek API', 'research-gateway']) {
    await expect(frame.getByRole('region', { name: channel, exact: true })).toContainText(
      modelName,
    );
  }
  await expect(rows.getByText(gateway, { exact: true })).toHaveCount(0);
  await expect(rows.getByText(official, { exact: true })).toHaveCount(0);
  await capture(host, info, '提供方模型按渠道区分');
  expect(trace(admin).filter(({ method }) => method === 'session/prompt')).toHaveLength(0);
  const initialTrace = readFileSync(admin.trace, 'utf8');
  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 390, height: 700 });
  const reopened = await admin.open(reopenedPage, { theme: 'dark' });
  await openMember(reopened.frame, first.name);
  const reopenedModel = modelControl(reopened.frame);
  await expect(reopenedModel).toHaveValue(official);
  await expect(reopenedModel.locator('option:checked')).toHaveText(officialLabel);
  await expectChannel(reopened.frame, 'DeepSeek API');
  await expect(effortControl(reopened.frame).locator('option:checked')).toHaveText('Max');
  const pane = reopened.frame.getByRole('main');
  const original = pane.getByText(official, { exact: true });
  await expect(original).toBeHidden();
  await assertFits(reopened);
  await pane.getByText('高级详情', { exact: true }).scrollIntoViewIfNeeded();
  await expect(reopenedModel).toBeInViewport({ ratio: 1 });
  await expect(effortControl(reopened.frame)).toBeInViewport({ ratio: 1 });
  await capture(reopened, info, '重开后窄窗显示已保存名称、渠道和推理强度');
  await pane.getByText('高级详情', { exact: true }).click();
  await expect(original).toBeVisible();
  await original.scrollIntoViewIfNeeded();
  await expect(original).toBeInViewport({ ratio: 1 });
  await assertFits(reopened);
  await capture(reopened, info, '窄窗中的完整原始 ID');
  expect(diagnostics(reopened)).toHaveLength(0);
  expect(readFileSync(admin.trace, 'utf8')).toBe(initialTrace);
});
