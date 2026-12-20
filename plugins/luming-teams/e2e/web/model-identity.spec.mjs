import { test as base, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

const account = JSON.stringify(['deepseek-account', 'deepseek-flash']);
const official = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const modelName = 'DeepSeek-V4.1-Flash';
const accountLabel = modelName + ' · DeepSeek Account';
const officialLabel = modelName + ' · DeepSeek Official';

function modelFixture(admin) {
  const entryPath = join(admin.directory, 'deepseek-model-agent.mjs');
  const source = readFileSync(admin.fixtureFile, 'utf8')
    .replaceAll("'model-small'", JSON.stringify(account))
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

test('DSH 成员首次显示历史模型名与渠道，原始 ID 仅展开后可复制，刷新前不启动诊断', async ({
  page,
  admin,
}, info) => {
  modelFixture(admin);
  const { members } = admin.configuration;
  const known = members.create(
    memberInput('已有记录成员', { modelId: account, reasoningEffort: 'high' }),
  );
  const newAccount = members.create(memberInput('未执行成员', { modelId: account }));
  const newOfficial = members.create(
    memberInput('官网渠道成员', { modelId: official, reasoningEffort: 'max' }),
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
  await expect(modelCaption(frame, newAccount.name)).toHaveText(
    'deepseek-flash · DeepSeek Account',
  );
  await expect(modelCaption(frame, newOfficial.name)).toHaveText(
    'deepseek-flash · DeepSeek Official',
  );
  await expect(modelCaption(frame, known.name)).not.toHaveAttribute('title', /deepseek-account/u);
  const model = modelControl(frame);
  await expect(model).toHaveValue(account);
  await expect(model).toBeDisabled();
  await expect(model.locator('option:checked')).toHaveText(modelName);
  await expect(effortControl(frame).locator('option:checked')).toHaveText('High');
  await expectChannel(frame, 'DeepSeek Account');
  await page.setViewportSize({ width: 1154, height: 800 });
  await page.evaluate(() => window.teamsHost.theme('dark'));
  const provider = pane.getByRole('combobox', { name: '提供方', exact: true });
  await expect(provider).toBeDisabled();
  await expect(pane.getByText('已有会话或任务记录，无法更换提供方。')).toBeVisible();
  const field = await provider.boundingBox();
  for (const text of ['渠道', 'DeepSeek Account']) {
    const box = await pane.getByText(text, { exact: true }).boundingBox();
    expect(box.x).toBeGreaterThan(field.x + field.width);
    expect(Math.abs(box.y + box.height / 2 - (field.y + field.height / 2))).toBeLessThan(1);
  }
  await capture(host, info, '双栏渠道与提供方控件对齐，说明文字独占第二行');
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.evaluate(() => window.teamsHost.theme('light'));
  const advanced = pane.getByText('高级详情', { exact: true });
  const raw = pane.getByText(account, { exact: true });
  await expect(advanced).toBeVisible();
  await expect(raw).toBeHidden();
  await expect(model).not.toHaveAccessibleDescription(/deepseek-account/u);
  await capture(host, info, '已执行模型名、渠道和强度');
  await advanced.click();
  await expect(raw).toBeVisible();
  await expect(raw).toHaveText(account);
  await expect(pane.getByText('模型 ID：' + account, { exact: true })).toBeVisible();
  await raw.click();
  expect(await raw.evaluate((node) => node.ownerDocument.getSelection().toString())).toBe(account);
  await page.keyboard.press('ControlOrMeta+c');
  const search = frame.getByRole('searchbox', { name: '搜索成员' });
  await search.focus();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(search).toHaveValue(account);
  await search.fill('');
  await search.fill('DeepSeek Official');
  await expect(directoryTarget(frame, newAccount.name)).toHaveCount(0);
  await expect(modelCaption(frame, newOfficial.name)).toHaveText(
    'deepseek-flash · DeepSeek Official',
  );
  await search.fill('');
  await expect(modelCaption(frame, newAccount.name)).toHaveText(
    'deepseek-flash · DeepSeek Account',
  );
  await capture(host, info, '展开高级详情并复制完整双元组模型 ID');
  await advanced.click();
  await expect(raw).toBeHidden();

  await openMember(frame, newAccount.name);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'DeepSeek Account');
  await openMember(frame, newOfficial.name);
  await expect(model).toHaveValue(official);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'DeepSeek Official');
  await expect(effortControl(frame).locator('option:checked')).toHaveText('Max');
  await capture(host, info, '未执行模型回退模型片段并显示官网渠道');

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
  const first = members.create(memberInput('成员甲', { modelId: account }));
  const second = members.create(memberInput('成员乙', { modelId: account }));
  const host = await admin.open(page);
  await expect(modelCaption(host.frame, first.name)).toHaveText('deepseek-flash');
  await expect(modelCaption(host.frame, second.name)).toHaveText('deepseek-flash');
  expect(diagnostics(host)).toHaveLength(0);

  const third = members.create(memberInput('成员丙', { modelId: official }));
  const store = createConfigurationStore(admin.directory);
  const provider = store.getProvider(first.providerId);
  const at = Date.now();
  for (const [index, values] of [[account, official], [account]].entries()) {
    store.recordProbe(provider, {
      at: at + index,
      status: 'ready',
      discovery: true,
      options: [
        {
          id: 'model',
          currentValue: account,
          choices: values.map((value) => ({ value, name: modelName })),
        },
      ],
    });
  }

  const reopened = await admin.open(await admin.newPage());
  await expect(modelCaption(reopened.frame, first.name)).toHaveText(accountLabel);
  await expect(modelCaption(reopened.frame, second.name)).toHaveText(accountLabel);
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
  const preview = JSON.stringify(['deepseek-account', 'deepseek-flash-preview']);
  const { members } = admin.configuration;
  const first = members.create(memberInput('正式模型成员', { modelId: account }));
  const second = members.create(memberInput('预览模型成员', { modelId: preview }));
  const third = members.create(memberInput('同正式模型成员', { modelId: account }));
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
  record([account, preview], 0);
  const host = await admin.open(page);
  const expected = [accountLabel + ' · deepseek-flash', accountLabel + ' · deepseek-flash-preview'];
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
    memberInput('账号渠道成员', { modelId: account, reasoningEffort: 'high' }),
  );
  const second = members.create(memberInput('官网渠道成员', { modelId: official }));
  await page.setViewportSize({ width: 1000, height: 700 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, first.name);
  const model = modelControl(frame);
  await expect(model.locator('option:checked')).toHaveText('deepseek-flash');
  await expectChannel(frame, 'DeepSeek Account');
  expect(diagnostics(host)).toHaveLength(0);
  expect(admin.traceExists()).toBe(false);
  await button(frame, '刷新模型').click();
  await expect(model).toBeEnabled();
  await expect(model.locator('option')).toHaveText([accountLabel, officialLabel]);
  await expect(model.locator('option:checked')).toHaveText(accountLabel);
  await expect(modelCaption(frame, first.name)).toHaveText(accountLabel);
  await expect(modelCaption(frame, second.name)).toHaveText(officialLabel);
  await expect(button(frame, '保存更改')).toBeDisabled();
  expect(diagnostics(host).map(({ args }) => args.command.modelId)).toEqual([undefined]);
  await capture(host, info, '两个同名模型按渠道区分');

  await model.selectOption({ label: officialLabel });
  await expect(effortControl(frame)).toBeEnabled();
  await expect(model).toHaveValue(official);
  await expect(model.locator('option:checked')).toHaveText(officialLabel);
  await expectChannel(frame, 'DeepSeek Official');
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
  for (const channel of ['DeepSeek Official', 'DeepSeek Account']) {
    await expect(frame.getByRole('region', { name: channel, exact: true })).toContainText(
      modelName,
    );
  }
  await expect(rows.getByText(account, { exact: true })).toHaveCount(0);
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
  await expectChannel(reopened.frame, 'DeepSeek Official');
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
