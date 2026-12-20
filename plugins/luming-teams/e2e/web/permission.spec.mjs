import { test as base, expect } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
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

function permission(frame, name) {
  return frame.getByRole('combobox', { name, exact: true });
}

async function openMember(frame, name) {
  await frame.getByRole('tab', { name: '成员' }).click();
  await frame.locator('.admin-directory-target').getByText(name, { exact: true }).click();
  await expect(frame.getByRole('main').getByRole('heading', { name, exact: true })).toBeVisible();
}

async function openProvider(frame) {
  await button(frame, '查看提供方').click();
  await expect(frame.getByRole('heading', { name: '服务状态' })).toBeVisible();
}

async function expectReadOnly(frame) {
  const actual = frame
    .getByRole('main')
    .locator('.teams-admin-fields__static-row')
    .filter({
      has: frame.getByText('实际权限', { exact: true }),
    });
  await expect(actual.getByText('只读', { exact: true })).toBeVisible();
  await expect(permission(frame, '默认权限')).toHaveCount(0);
}

test('提供方与成员分别显式选择可写权限，重开后恢复，提供方降权限制实际权限', async ({
  page,
  admin,
}, info) => {
  const { members, provider } = admin.configuration;
  const member = members.create(
    memberInput('工作区维护员', { modelId: 'model-large', reasoningEffort: 'max' }),
  );
  const reader = members.create(memberInput('只读复核员'));
  const providerId = member.providerId;
  const providerMode = () => provider.get(providerId).settings.permissionMode ?? 'read-only';
  const memberMode = (id) => members.get(id).permissionMode ?? 'read-only';
  expect(providerMode()).toBe('read-only');
  expect(memberMode(member.id)).toBe('read-only');

  await page.setViewportSize({ width: 1000, height: 850 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await expectReadOnly(frame);
  await frame.getByText('实际权限', { exact: true }).scrollIntoViewIfNeeded();
  await capture(host, info, '成员预置执行权限为只读');

  await openProvider(frame);
  const ceiling = permission(frame, '权限上限');
  await expect(ceiling).toHaveValue('read-only');
  await expect(ceiling.locator('option')).toHaveText(['只读', '工作区可读写']);
  await ceiling.selectOption({ label: '工作区可读写' });
  expect(providerMode()).toBe('read-only');
  await expect(button(frame, '保存更改')).toBeEnabled();
  await expect(frame.getByText(/没有已启用的成员会恢复写权限/u)).toBeVisible();
  await ceiling.scrollIntoViewIfNeeded();
  await capture(host, info, '提供方明确选择工作区可读写上限');
  await button(frame, '保存更改').click();
  await expect.poll(providerMode).toBe('workspace-write');
  await expect(button(frame, '保存更改')).toBeDisabled();
  await expect(ceiling).toHaveValue('workspace-write');
  await expect(frame.getByText(/没有已启用的成员会恢复写权限/u)).toHaveCount(0);

  await openMember(frame, reader.name);
  await expect(permission(frame, '默认权限')).toHaveValue('read-only');
  expect(memberMode(reader.id)).toBe('read-only');
  await openMember(frame, member.name);
  const memberPermission = permission(frame, '默认权限');
  await expect(memberPermission).toHaveValue('read-only');
  await expect(memberPermission.locator('option')).toHaveText(['只读', '工作区可读写']);
  await memberPermission.selectOption({ label: '工作区可读写' });
  expect(memberMode(member.id)).toBe('read-only');
  await expect(button(frame, '保存更改')).toBeEnabled();
  await memberPermission.scrollIntoViewIfNeeded();
  await capture(host, info, '成员主动选择默认工作区可读写');
  await button(frame, '保存更改').click();
  await expect.poll(() => members.get(member.id).permissionMode).toBe('workspace-write');
  await expect(button(frame, '保存更改')).toBeDisabled();
  const saved = members.get(member.id);
  expect(saved).toMatchObject({ modelId: member.modelId, reasoningEffort: member.reasoningEffort });
  expect(memberMode(reader.id)).toBe('read-only');

  await page.close();
  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 390, height: 760 });
  const reopened = await admin.open(reopenedPage, { theme: 'dark' });
  await openMember(reopened.frame, member.name);
  const restoredPermission = permission(reopened.frame, '默认权限');
  await expect(restoredPermission).toHaveValue('workspace-write');
  await expect(button(reopened.frame, '保存更改')).toBeDisabled();
  await restoredPermission.scrollIntoViewIfNeeded();
  await assertFits(reopened);
  await capture(reopened, info, '暗色窄窗-跨页面恢复已授权成员权限');

  await openProvider(reopened.frame);
  const restoredCeiling = permission(reopened.frame, '权限上限');
  await expect(restoredCeiling).toHaveValue('workspace-write');
  await restoredCeiling.selectOption({ label: '只读' });
  await button(reopened.frame, '保存更改').click();
  await expect.poll(providerMode).toBe('read-only');
  await expect(button(reopened.frame, '保存更改')).toBeDisabled();
  await openMember(reopened.frame, member.name);
  await expectReadOnly(reopened.frame);
  const limited = reopened.frame.getByText(
    /提供方权限上限为只读，已保留成员原默认权限为工作区可读写/u,
  );
  await expect(limited).toBeVisible();
  await expect(button(reopened.frame, '保存更改')).toBeDisabled();
  await limited.scrollIntoViewIfNeeded();
  await assertFits(reopened);
  await capture(reopened, info, '提供方降权后成员实际权限受限并保留原设定');
  expect(members.get(member.id)).toEqual(saved);
  expect(memberMode(reader.id)).toBe('read-only');
});

test('提供方恢复可写上限前展示受影响成员，取消与保存后清除提示', async ({ page, admin }, info) => {
  const { provider, members } = admin.configuration;
  const initial = provider.get('deepseek-harness');
  const writable = provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, permissionMode: 'workspace-write' },
  });
  const editor = members.create(memberInput('工作区编辑员', { permissionMode: 'workspace-write' }));
  const maintainer = members.create(
    memberInput('文件维护员', { permissionMode: 'workspace-write' }),
  );
  const inactive = members.create(
    memberInput('已停用编辑员', { enabled: false, permissionMode: 'workspace-write' }),
  );
  const reader = members.create(memberInput('只读复核员', { permissionMode: 'read-only' }));
  const limited = provider.update(writable.id, writable.revision, {
    settings: { ...writable.settings, permissionMode: 'read-only' },
  });
  const candidates = () => new Map(members.candidates().map((member) => [member.id, member]));
  expect(candidates().get(editor.id).permissionMode).toBeUndefined();
  expect(candidates().get(maintainer.id).permissionMode).toBeUndefined();
  expect(candidates().has(inactive.id)).toBe(false);

  await page.setViewportSize({ width: 390, height: 760 });
  const host = await admin.open(page, { theme: 'dark' });
  const { frame } = host;
  await openMember(frame, editor.name);
  await expectReadOnly(frame);
  await openProvider(frame);
  const ceiling = permission(frame, '权限上限');
  const notice = frame.getByText(/将恢复工作区可写资格/u);
  await expect(ceiling).toHaveValue('read-only');
  await expect(notice).toHaveCount(0);
  await ceiling.selectOption('workspace-write');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('2 位已启用成员将恢复工作区可写资格');
  await expect(notice).toContainText(editor.name);
  await expect(notice).toContainText(maintainer.name);
  await expect(notice).toContainText(`1 位已停用成员（${inactive.name}），启用后才可执行`);
  await expect(notice).not.toContainText(reader.name);
  await expect(notice).toContainText('其他关联成员的权限不变。每次任务仍须显式授权');
  expect(provider.get(initial.id)).toEqual(limited);
  await notice.scrollIntoViewIfNeeded();
  await assertFits(host);
  await capture(host, info, '暗色窄窗-恢复权限前展示受影响成员及停用成员');

  await ceiling.selectOption('read-only');
  await expect(notice).toHaveCount(0);
  await ceiling.selectOption('workspace-write');
  await expect(notice).toBeVisible();
  await button(frame, '取消').click();
  await expect(ceiling).toHaveValue('read-only');
  await expect(notice).toHaveCount(0);
  expect(provider.get(initial.id)).toEqual(limited);

  await ceiling.selectOption('workspace-write');
  await expect(notice).toBeVisible();
  await button(frame, '保存更改').click();
  await expect.poll(() => provider.get(initial.id).settings.permissionMode).toBe('workspace-write');
  await expect(button(frame, '保存更改')).toBeDisabled();
  await expect(notice).toHaveCount(0);
  for (const member of [editor, maintainer, inactive, reader]) {
    expect(members.get(member.id)).toEqual(member);
  }
  expect(candidates().get(editor.id).permissionMode).toBe('workspace-write');
  expect(candidates().get(maintainer.id).permissionMode).toBe('workspace-write');
  expect(candidates().has(inactive.id)).toBe(false);
  expect(candidates().get(reader.id).permissionMode).toBeUndefined();
  await openMember(frame, editor.name);
  await expect(permission(frame, '默认权限')).toHaveValue('workspace-write');
  await button(frame, '返回目录').click();
  await openMember(frame, reader.name);
  await expect(permission(frame, '默认权限')).toHaveValue('read-only');
});

test('本机 ACP 提供方及成员无可写权限选项', async ({ page, admin }, info) => {
  const provider = admin.configuration.provider.create({
    name: '本机只读适配器',
    enabled: true,
    kind: 'acp',
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const member = admin.configuration.members.create(
    memberInput('本机适配器成员', { providerId: provider.id }),
  );
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await expectReadOnly(frame);
  await expect(frame.locator('option[value="workspace-write"]')).toHaveCount(0);
  await capture(host, info, '本机 ACP 成员只显示实际只读权限');
  await openProvider(frame);
  await expect(frame.locator('.teams-admin-fields__service')).toContainText('最近可用');
  await expect(permission(frame, '权限上限')).toHaveCount(0);
  await expect(frame.locator('option[value="workspace-write"]')).toHaveCount(0);
  await capture(host, info, '本机 ACP 提供方没有可写权限选择器');
  expect(admin.configuration.provider.get(provider.id).settings.permissionMode ?? 'read-only').toBe(
    'read-only',
  );
  expect(admin.configuration.members.get(member.id).permissionMode ?? 'read-only').toBe(
    'read-only',
  );
});

test('重新启用可写提供方前展示恢复写资格的成员，取消或保存后清除提示', async ({
  page,
  admin,
}, info) => {
  const { provider, members } = admin.configuration;
  const initial = provider.get('deepseek-harness');
  const writable = provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, permissionMode: 'workspace-write' },
  });
  const editor = members.create(memberInput('启用的编辑员', { permissionMode: 'workspace-write' }));
  const inactive = members.create(
    memberInput('停用的编辑员', { enabled: false, permissionMode: 'workspace-write' }),
  );
  const reader = members.create(memberInput('只读复核员'));
  const disabled = provider.update(writable.id, writable.revision, { enabled: false });
  expect(members.candidates()).toEqual([]);

  await page.setViewportSize({ width: 390, height: 760 });
  const host = await admin.open(page, { theme: 'dark' });
  const { frame } = host;
  await openMember(frame, editor.name);
  await openProvider(frame);
  const enabled = frame.getByRole('checkbox', { name: '已启用' });
  const ceiling = permission(frame, '权限上限');
  const notice = frame.getByText(/将恢复工作区可写资格/u);
  await expect(enabled).not.toBeChecked();
  await expect(ceiling).toHaveValue('workspace-write');
  await expect(notice).toHaveCount(0);

  await enabled.check();
  await expect(notice).toContainText(
    `保存后，1 位已启用成员将恢复工作区可写资格（${editor.name}）`,
  );
  await expect(notice).toContainText(`1 位已停用成员（${inactive.name}），启用后才可执行`);
  await expect(notice).not.toContainText(reader.name);
  await expect(notice).toContainText('每次任务仍须显式授权');
  expect(provider.get(initial.id)).toEqual(disabled);
  await notice.scrollIntoViewIfNeeded();
  await assertFits(host);
  await capture(host, info, '暗色窄窗-启用可写提供方前提示恢复写资格');

  await ceiling.selectOption('read-only');
  await expect(notice).toHaveCount(0);
  await ceiling.selectOption('workspace-write');
  await expect(notice).toBeVisible();
  await enabled.uncheck();
  await expect(notice).toHaveCount(0);
  await expect(button(frame, '保存更改')).toBeDisabled();
  await enabled.check();
  await button(frame, '取消').click();
  await expect(enabled).not.toBeChecked();
  await expect(notice).toHaveCount(0);
  expect(provider.get(initial.id)).toEqual(disabled);

  await enabled.check();
  await expect(notice).toBeVisible();
  await button(frame, '保存更改').click();
  await expect.poll(() => provider.get(initial.id).enabled).toBe(true);
  await expect(button(frame, '保存更改')).toBeDisabled();
  await expect(notice).toHaveCount(0);
  for (const member of [editor, inactive, reader]) {
    expect(members.get(member.id)).toEqual(member);
  }
  const candidates = new Map(members.candidates().map((member) => [member.id, member]));
  expect(candidates.get(editor.id).permissionMode).toBe('workspace-write');
  expect(candidates.get(reader.id).permissionMode).toBeUndefined();
  expect(candidates.has(inactive.id)).toBe(false);
});

for (const explicit of [false, true]) {
  test(`权限切回${explicit ? '显式' : '缺省'}只读后不产生待保存修改或新的配置版本`, async ({
    page,
    admin,
  }) => {
    const { provider, members } = admin.configuration;
    const initial = provider.get('deepseek-harness');
    const settings = { ...initial.settings };
    delete settings.permissionMode;
    if (explicit) {
      settings.permissionMode = 'read-only';
    }
    const readOnlyProvider = provider.update(initial.id, initial.revision, { settings });
    const member = members.create(
      memberInput('只读复核员', explicit ? { permissionMode: 'read-only' } : {}),
    );
    const host = await admin.open(page);
    const { frame } = host;
    const save = button(frame, '保存更改');
    await openMember(frame, member.name);
    await openProvider(frame);
    const ceiling = permission(frame, '权限上限');
    await ceiling.selectOption('workspace-write');
    await expect(save).toBeEnabled();
    await ceiling.selectOption('read-only');
    await expect(save).toBeDisabled();
    await expect(button(frame, '取消')).toBeDisabled();
    expect(provider.get(initial.id)).toEqual(readOnlyProvider);

    await ceiling.selectOption('workspace-write');
    await save.click();
    await expect.poll(() => provider.get(initial.id).revision).toBe(readOnlyProvider.revision + 1);
    await expect(save).toBeDisabled();
    await openMember(frame, member.name);
    const mode = permission(frame, '默认权限');
    await mode.selectOption('workspace-write');
    await expect(save).toBeEnabled();
    await mode.selectOption('read-only');
    await expect(save).toBeDisabled();
    await expect(button(frame, '取消')).toBeDisabled();
    expect(members.get(member.id)).toEqual(member);
    await openProvider(frame);
    await expect(frame.getByRole('dialog')).toHaveCount(0);
    expect(host.operations.filter(({ args }) => args.command.action === 'updateMember')).toEqual(
      [],
    );
    expect(
      host.operations.filter(({ args }) => args.command.action === 'updateProvider'),
    ).toHaveLength(1);
  });
}

test('只读切回后并发提升权限，保留本地独立更改时采用远端权限', async ({ page, admin }) => {
  const { provider, members } = admin.configuration;
  const initial = provider.get('deepseek-harness');
  const member = members.create(memberInput('并发编辑员'));
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await openProvider(frame);
  const ceiling = permission(frame, '权限上限');
  await ceiling.selectOption('workspace-write');
  await ceiling.selectOption('read-only');
  await frame.getByRole('textbox', { name: '名称' }).fill('提供方本地名称');
  const remoteProvider = provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, permissionMode: 'workspace-write' },
  });
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await button(dialog, '核对更改').click();
  await button(dialog, '保留我的修改').click();
  await expect(ceiling).toHaveValue('workspace-write');
  await button(frame, '保存更改').click();
  await expect.poll(() => provider.get(initial.id).revision).toBe(remoteProvider.revision + 1);
  await expect(button(frame, '保存更改')).toBeDisabled();

  await openMember(frame, member.name);
  const mode = permission(frame, '默认权限');
  await mode.selectOption('workspace-write');
  await mode.selectOption('read-only');
  await frame.getByRole('textbox', { name: '职责指令' }).fill('本地职责指令');
  const remoteMember = members.update(member.id, member.revision, {
    permissionMode: 'workspace-write',
  });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await button(dialog, '核对更改').click();
  await button(dialog, '保留我的修改').click();
  await expect(mode).toHaveValue('workspace-write');
  await button(frame, '保存更改').click();
  await expect
    .poll(() => members.get(member.id))
    .toMatchObject({
      revision: remoteMember.revision + 1,
      permissionMode: 'workspace-write',
      instructions: '本地职责指令',
    });
});

test('成员切换提供方时重置原写权限，切回原只读配置后不保存新版本', async ({ page, admin }) => {
  const { provider, members } = admin.configuration;
  const initial = provider.get('deepseek-harness');
  provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, permissionMode: 'workspace-write' },
  });
  const target = provider.create({
    kind: 'acp',
    name: '本机适配器',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const reader = members.create(memberInput('切换提供方的只读成员'));
  const writer = members.create(
    memberInput('切换提供方的可写成员', { permissionMode: 'workspace-write' }),
  );
  const { frame } = await admin.open(page);
  const selectedProvider = permission(frame, '提供方');
  const model = permission(frame, '模型');
  const save = button(frame, '保存更改');
  await openMember(frame, reader.name);
  await selectedProvider.selectOption(target.id);
  await expectReadOnly(frame);
  await selectedProvider.selectOption(initial.id);
  await button(frame, '刷新模型').click();
  await model.selectOption(reader.modelId);
  await expect(permission(frame, '默认权限')).toHaveValue('read-only');
  await expect(permission(frame, '推理强度')).toBeEnabled();
  await expect(save).toBeDisabled();
  await expect(button(frame, '取消')).toBeDisabled();
  expect(members.get(reader.id)).toEqual(reader);

  await openMember(frame, writer.name);
  await selectedProvider.selectOption(target.id);
  await expectReadOnly(frame);
  await expect(frame.getByText(/已保留成员原默认权限为工作区可读写/u)).toHaveCount(0);
  await button(frame, '刷新模型').click();
  await model.selectOption(writer.modelId);
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => members.get(writer.id).providerId).toBe(target.id);
  expect(members.get(writer.id).permissionMode).toBeUndefined();
});
