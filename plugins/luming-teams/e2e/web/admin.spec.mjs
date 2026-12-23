import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { memberInput } from '../../tests/support/member.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
import { join } from 'node:path';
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

function providerTab(frame) {
  return frame.getByRole('tab', { name: '提供方' });
}

function memberTab(frame) {
  return frame.getByRole('tab', { name: '成员' });
}

function taskTab(frame) {
  return frame.getByRole('tab', { name: '任务', exact: true });
}

function batchTarget(frame, title) {
  return frame.locator('.admin-directory-target').getByText(title, { exact: true });
}

async function openTask(frame, title) {
  await batchTarget(frame, title).click();
  await expect(
    frame.getByRole('main').getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await expect(frame.getByRole('heading', { name: '成员任务', exact: true })).toBeVisible();
  const row = frame.locator('.admin-batch-task-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByText('详情', { exact: true })).toBeVisible();
  await row.click();
  await expect(frame.getByRole('article')).toBeVisible();
}

function detailTab(frame, name) {
  return frame.getByRole('tab', { name, exact: true });
}

async function select(frame, label, option) {
  const control = frame.getByRole('combobox', { name: label, exact: true });
  await control.selectOption({ label: option });
}

async function memberByName(admin, name) {
  await expect
    .poll(() => admin.configuration.members.list().some((item) => item.name === name))
    .toBe(true);

  return admin.configuration.members.list().find((item) => item.name === name);
}

async function providerByName(admin, name) {
  await expect
    .poll(() => admin.configuration.provider.list().some((item) => item.name === name))
    .toBe(true);

  return admin.configuration.provider.list().find((item) => item.name === name);
}

async function openMember(frame, name) {
  await frame.locator('.admin-directory-target').getByText(name, { exact: true }).click();
  await expect(frame.getByRole('heading', { name, exact: true })).toBeVisible();
}

async function changeAvatar(frame, name) {
  const trigger = button(frame, '更换头像');
  await trigger.click();
  const option = button(frame.getByRole('dialog'), name);
  const icon = await option.locator('img').getAttribute('src');
  await option.click();
  await expect(frame.getByRole('dialog')).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger.locator('img')).toHaveAttribute('src', icon);
  return icon;
}

async function fillMember(frame, name) {
  await field(frame, '职位名称').fill(name);
  await field(frame, '职责简介').fill('负责实际用户界面核查');
  await field(frame, '职责指令').fill('遵守施工约定，提交具体证据。');
}

async function openMore(frame, label, action) {
  const trigger = button(frame, label);
  await trigger.click();
  await frame.getByRole('menuitem', { name: action, exact: true }).click();
}

async function confirmDelete(frame, action) {
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await button(dialog, action).click();
}

test('成员档案聚合身份和简介，职责先于执行配置，取消还原，头像可用键盘选择', async ({
  page,
  admin,
}, info) => {
  const original = admin.configuration.members.create(
    memberInput('架构师', { description: '梳理系统边界', avatar: 'owl' }),
  );
  await page.setViewportSize({ width: 1220, height: 820 });
  const host = await admin.open(page);
  const { frame } = host;
  const profile = frame.locator('.admin-pane-heading');
  await expect(profile.getByText(original.description, { exact: true })).toBeVisible();
  await expect(field(frame, '职位名称')).toHaveCount(0);
  await expect(frame.getByRole('group', { name: '成员头像' })).toHaveCount(0);
  const instructions = field(frame, '职责指令');
  const config = frame.getByRole('heading', { name: '执行配置' });
  await expect(config).toBeVisible();
  const textBox = await instructions.boundingBox();
  expect((await config.boundingBox()).y).toBeGreaterThanOrEqual(textBox.y + textBox.height);
  await capture(host, info, '成员档案-身份职责与执行配置');
  const change = button(profile, '更换头像');
  await change.press('Enter');
  await expect(button(frame.getByRole('dialog'), '猫头鹰')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(change).toBeFocused();
  await expect(button(frame, '保存更改')).toBeDisabled();
  await button(profile, '编辑职位与简介').press('Enter');
  await expect(field(frame, '职位名称')).toBeFocused();
  await field(frame, '职位名称').fill('架构复核员');
  await field(frame, '职责简介').fill('新的介绍');
  await changeAvatar(frame, '蓝鲸');
  await capture(host, info, '成员档案-原位编辑');
  await button(frame, '取消').click();
  await expect(profile.getByRole('heading', { name: original.name })).toBeVisible();
  await expect(profile.getByText(original.description)).toBeVisible();
  expect(admin.configuration.members.get(original.id)).toEqual(original);
});

test('已保存的模型只展示当前值，按需刷新后明暗主题下均能选择', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(
    memberInput('前端工程师', { modelId: 'model-large', reasoningEffort: 'max' }),
  );
  await page.setViewportSize({ width: 1220, height: 840 });
  const host = await admin.open(page, { theme: 'dark' });
  const { frame } = host;
  await openMember(frame, member.name);
  const model = frame.getByRole('combobox', { name: '模型', exact: true });
  const effort = frame.getByRole('combobox', { name: '推理强度', exact: true });
  const brand = frame.locator('.admin-brand');
  await expect(brand).toHaveCSS('font-style', 'italic');
  await expect(brand).toHaveCSS('font-size', '29px');
  await expect(brand).toHaveCSS('font-weight', '900');
  await expect(brand).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(model).toHaveValue('model-large');
  await expect(model).toBeDisabled();
  await expect(model.locator('option:checked')).toHaveText('model-large');
  await expect(effort.locator('option:checked')).toHaveText('Max');
  await expect(frame.locator('select option:disabled:not([hidden])')).toHaveCount(0);
  await expect(button(frame, '保存更改')).toBeDisabled();
  await capture(host, info, '暗色-已保存模型和头像');
  expect(host.operations.some(({ args }) => args.command.action === 'discoverOptions')).toBe(false);
  await button(frame, '刷新模型').click();
  await expect(model).toBeEnabled();
  await expect(model.locator('option:checked')).toHaveText('Large');
  await expect(effort.locator('option:checked')).toHaveText('Max');
  await expect(button(frame, '保存更改')).toBeDisabled();
  for (const theme of ['light', 'dark']) {
    await model.focus();
    await page.evaluate((next) => window.teamsHost.theme(next), theme);
    await expect(frame.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(model).toBeFocused();
    const label = frame.locator('.teams-ui-field__required').first();
    await expect(label).toHaveCSS(
      'color',
      theme === 'light' ? 'rgb(163, 52, 68)' : 'rgb(255, 153, 150)',
    );
    await expect(label).toHaveAttribute('aria-hidden', 'true');
    await expect(model).toHaveAttribute('required', '');
    await expect(model.locator('option:checked')).toHaveCSS(
      'background-color',
      theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(45, 45, 43)',
    );
    await expect(model.locator('option:checked')).toHaveCSS(
      'color',
      theme === 'light' ? 'rgb(25, 24, 18)' : 'rgb(241, 241, 239)',
    );
    await model.click();
    await page.keyboard.press('Escape');
    await expect(model).toHaveValue('model-large');
    await capture(host, info, theme + '-模型刷新后');
    await button(frame, '成员更多操作').click();
    const menu = frame.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: '上移' })).toHaveCSS('opacity', '1');
    await capture(host, info, theme + '-操作菜单');
    await menu.getByRole('menuitem', { name: '删除成员' }).click();
    await expect(frame.getByRole('dialog')).toBeVisible();
    await capture(host, info, theme + '-确认窗口');
    await page.keyboard.press('Escape');
  }
  await select(frame, '模型', 'Small');
  await expect(effort).toBeEnabled();
  await select(frame, '推理强度', 'High');
  await button(frame, '保存更改').click();
  await expect.poll(() => admin.configuration.members.get(member.id).reasoningEffort).toBe('high');
  expect(admin.configuration.members.get(member.id).modelId).toBe('model-small');
});

test('八个头像在窄窗分两行，切换主题保留选择，重新打开后仍能看到新头像', async ({
  page,
  admin,
}, info) => {
  const member = admin.configuration.members.create(memberInput('视觉设计师'));
  await page.setViewportSize({ width: 320, height: 720 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await expect(frame.locator('.admin-brand')).toHaveCSS('font-size', '22px');
  const group = frame.getByRole('group', { name: '成员头像' });
  const trigger = button(frame, '更换头像');
  await trigger.click();
  const choices = group.getByRole('button');
  await expect(choices).toHaveCount(8);
  const images = await group
    .locator('img')
    .evaluateAll((nodes) => nodes.map((node) => node.currentSrc));
  expect(new Set(images).size).toBe(8);
  const rows = await choices.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().top),
  );
  expect(new Set(rows).size).toBe(2);
  expect(rows[3]).toBe(rows[0]);
  expect(rows[7]).toBe(rows[4]);
  for (const name of ['青蛙', '兔子', '熊猫', '小熊']) {
    const choice = button(group, name);
    const icon = await choice.locator('img').getAttribute('src');
    await choice.click();
    await expect(trigger).toBeFocused();
    await expect(trigger.locator('img')).toHaveAttribute('src', icon);
    await trigger.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
  }
  await group.scrollIntoViewIfNeeded();
  await assertFits(host);
  await capture(host, info, '窄窗-明色八个头像');
  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(button(group, '小熊')).toHaveAttribute('aria-pressed', 'true');
  await capture(host, info, '窄窗-暗色八个头像');
  await page.keyboard.press('Escape');
  await button(frame, '保存更改').click();
  await expect.poll(() => admin.configuration.members.get(member.id).avatar).toBe('bear');
  const reopened = await admin.open(await admin.newPage(), { threadId: 'check-avatar' });
  await openMember(reopened.frame, member.name);
  await button(reopened.frame, '更换头像').click();
  await expect(button(reopened.frame, '小熊')).toHaveAttribute('aria-pressed', 'true');
});

test('在 Thread 中建立第一个成员，保存重开后编辑、复制、排序和删除', async ({
  page,
  admin,
}, info) => {
  const host = await admin.open(page);
  const { frame } = host;
  await expect(frame.getByText('组建你的鹿鸣团队', { exact: true })).toBeVisible();
  await capture(host, info, '01-空团队');
  await button(frame, '添加成员').last().click();
  await expect(field(frame, '职位名称')).toBeFocused();
  await fillMember(frame, '交互检查官');
  await expect(frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await expect(frame.getByText(/@team/u)).toHaveCount(0);
  await button(frame, '刷新模型').click();
  await select(frame, '模型', 'Small');
  await changeAvatar(frame, '蓝鲸');
  await capture(host, info, '02-新增成员与动态模型选择');
  await button(frame, '保存更改').click();
  const created = await memberByName(admin, '交互检查官');
  expect(created.modelId).toBe('model-small');
  expect(created.instructions).toBe('遵守施工约定，提交具体证据。');
  await expect(frame.getByRole('heading', { name: created.name, exact: true })).toBeVisible();
  await expect(frame.getByText(/@team.*鹿鸣团队.*Tab.*职位.*发送任务/u)).toBeInViewport();
  expect(admin.configuration.members.bindings(created.id)).toHaveLength(0);
  await capture(host, info, '03-成员保存');

  const secondPage = await admin.newPage();
  const reopened = await admin.open(secondPage, { threadId: 'admin-reopen', root: admin.other });
  await openMember(reopened.frame, created.name);
  await expect(reopened.frame.getByText(/@team/u)).toHaveCount(0);
  await expect(reopened.frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await expect(field(reopened.frame, '职责指令')).toHaveValue(created.instructions);
  await button(reopened.frame, '编辑职位与简介').click();
  await field(reopened.frame, '职责简介').fill('检查焦点与窄窗');
  await button(reopened.frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.members.get(created.id).description)
    .toBe('检查焦点与窄窗');
  await expect(reopened.frame.getByText(/@team/u)).toHaveCount(0);
  await button(reopened.frame, '编辑职位与简介').click();
  await field(reopened.frame, '职责简介').fill('不保存的修改');
  await button(reopened.frame, '取消').click();
  await expect(reopened.frame.locator('.admin-pane-heading')).toContainText('检查焦点与窄窗');

  await openMore(reopened.frame, '成员更多操作', '复制成员');
  await field(reopened.frame, '职位名称').fill('交互检查官副本');
  await button(reopened.frame, '保存更改').click();
  const copied = await memberByName(admin, '交互检查官副本');
  expect(copied.id).not.toBe(created.id);
  expect(copied.instructions).toBe(created.instructions);
  expect(copied.modelId).toBe(created.modelId);
  expect(admin.configuration.members.bindings(copied.id)).toHaveLength(0);
  await expect(reopened.frame.getByText(/@team/u)).toHaveCount(0);
  await openMember(reopened.frame, copied.name);
  await openMore(reopened.frame, '成员更多操作', '上移');
  await expect.poll(() => admin.configuration.members.list()[0].id).toBe(copied.id);
  await capture(reopened, info, '04-已复制并调整成员顺序');
  await openMore(reopened.frame, '成员更多操作', '删除成员');
  await expect(reopened.frame.getByRole('dialog')).toContainText('所有项目');
  await capture(reopened, info, '05-删除确认');
  await confirmDelete(reopened.frame, '删除成员');
  await expect
    .poll(() => admin.configuration.members.list().map((item) => item.id))
    .toEqual([created.id]);
});

test('首位成员停用时不提示委派，保存不会触发任务', async ({ page, admin }, info) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const host = await admin.open(page, { theme: 'dark' });
  const { frame } = host;
  await button(frame, '添加成员').first().click();
  await fillMember(frame, '待启用成员');
  await frame.getByRole('checkbox', { name: '已启用' }).uncheck();
  await button(frame, '刷新模型').click();
  await select(frame, '模型', 'Small');
  await expect(frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await button(frame, '保存更改').click();
  await expect(frame.getByText('已保存更改', { exact: true })).toBeVisible();
  const saved = await memberByName(admin, '待启用成员');
  expect(saved.enabled).toBe(false);
  expect(admin.configuration.members.bindings(saved.id)).toHaveLength(0);
  await expect(frame.getByText(/@team/u)).toHaveCount(0);
  await assertFits(host);
  await capture(host, info, '停用成员不展示首次委派');
});

test('从面板添加职位，通过原生引用协议派发，卡片与项目历史同步同一次验收', async ({
  page,
  admin,
}, info) => {
  await page.setViewportSize({ width: 1220, height: 820 });
  const panel = await admin.open(page);
  const { frame } = panel;
  await button(frame, '添加成员').last().click();
  await fillMember(frame, '界面审查官');
  const icon = await changeAvatar(frame, '熊猫');
  await button(frame, '刷新模型').click();
  await select(frame, '模型', 'Small');
  await button(frame, '保存更改').click();
  const member = await memberByName(admin, '界面审查官');
  await expect(frame.getByText(/@team.*Tab/u)).toBeInViewport();
  expect(member.avatar).toBe('panda');
  await expect(frame.locator('.admin-directory-target[aria-current="true"] img')).toHaveAttribute(
    'src',
    icon,
  );
  const search = frame.getByRole('searchbox', { name: '搜索成员' });
  await search.fill('实际用户界面');
  await expect(frame.getByRole('list', { name: '成员' }).getByText(member.name)).toBeVisible();
  await search.fill('不存在的职位');
  await button(frame, '清除搜索').click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await capture(panel, info, '19-保存职位并清除搜索');

  const model = await admin.model();
  const { connection, metadata } = model;
  const mentions = connection.client.getServerCapabilities().extensions['openai/mentions'];
  const candidates = await connection.invoke(
    mentions.searchTool,
    { query: '实际用户界面' },
    metadata,
  );
  const [choice] = candidates.structuredContent.items;
  expect(choice.icons[0].src).toBe(icon);
  const resource = await connection.client.readResource({ uri: choice.uri });
  const { memberId } = JSON.parse(resource.contents[0].text);
  expect(memberId).toBe(member.id);
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(0);
  const input = request(memberId, 'from-panel', { title: '检查缩放后的焦点' });
  const start = await connection.invoke('team_start', input, metadata);
  const { taskId } = start.structuredContent;
  const card = await admin.openCard(model, start);
  const delivery = (await connection.invoke('team_wait', { taskId }, metadata)).structuredContent;
  expect(delivery.status).toBe('submitted');
  expect(delivery.delivery.content).toContain(input.instructions);
  await expect(card.frame.locator('[data-status="submitted"]')).toBeVisible();
  await expect(card.frame.getByText(member.name)).toBeVisible();
  await expect(card.frame.locator('.card-avatar img')).toHaveAttribute('src', icon);
  await expect(card.frame.getByText('Small', { exact: true })).toBeVisible();
  await capture(card, info, '20-实际任务待验收');
  await connection.invoke(
    'team_review',
    { taskId, reviewToken: delivery.reviewToken, ...verdict(delivery.revision) },
    metadata,
  );
  await expect(card.frame.locator('[data-status="accepted"]')).toBeVisible();
  await card.frame.locator('summary').click();
  await expect(
    card.frame.locator('.detail-content').getByText('已复核', { exact: true }),
  ).toBeVisible();
  await capture(card, info, '21-同一任务验收通过');
  expect(card.operations.length).toBeGreaterThan(0);
  expect(card.operations.every(({ args }) => args.taskId === taskId)).toBe(true);
  await page.bringToFront();
  await expect(frame.getByText(/@team/u)).toHaveCount(0, { timeout: 12000 });
  await taskTab(frame).click();
  await openTask(frame, input.title);
  await detailTab(frame, '验收记录').click();
  await expect(frame.getByText('已复核', { exact: true })).toBeVisible();
  await detailTab(frame, '任务要求').click();
  await expect(
    frame.locator('.admin-detail-metadata').getByText('Small', { exact: true }),
  ).toBeVisible();
  const read = panel.operations.find(({ args }) => args.command.action === 'detail');
  expect(read.args.command.taskId).toBe(taskId);
  const listed = (await connection.invoke('team_list', { memberId }, metadata)).structuredContent;
  expect(listed.items.map((task) => task.taskId)).toEqual([taskId]);
  expect(admin.configuration.members.bindings(memberId)).toHaveLength(1);
});

test('用户编辑与 Astra 同时写入时，保留草稿并提示核对新版本', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('版本协作员'));
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await field(frame, '职责指令').fill('尚未保存的职责修改');
  const { connection, metadata } = await admin.model();
  const changed = await connection.invoke(
    'team_member_update',
    {
      memberId: member.id,
      expectedRevision: member.revision,
      changes: { description: 'Astra 负责核对已确认值' },
    },
    metadata,
  );
  expect(changed.structuredContent).toBeTruthy();
  await expect
    .poll(() => admin.configuration.members.get(member.id).description)
    .toBe('Astra 负责核对已确认值');
  await page.bringToFront();
  await button(frame, '保存更改').click();
  await expect(frame.getByText('成员配置已更新', { exact: true })).toBeVisible();
  await capture(host, info, '06-Astra写入后发生版本冲突');
  await button(frame.getByRole('dialog'), '核对更改').click();
  await expect(
    frame.getByRole('dialog').getByText('尚未保存的职责修改', { exact: true }),
  ).toBeVisible();
  await button(frame, '采用最新配置').click();
  await expect(frame.locator('.admin-pane-heading')).toContainText('Astra 负责核对已确认值');
  await expect(field(frame, '职责指令')).toHaveValue(member.instructions);
  expect(admin.configuration.members.get(member.id).instructions).toBe(member.instructions);
  await capture(host, info, '07-核对并采用Astra的配置');
  await button(frame, '编辑职位与简介').click();
  await field(frame, '职责简介').fill('用户确认的职责简介');
  await connection.invoke(
    'team_member_update',
    {
      memberId: member.id,
      expectedRevision: admin.configuration.members.get(member.id).revision,
      changes: { instructions: 'Astra 更新职责指令' },
    },
    metadata,
  );
  await button(frame, '保存更改').click();
  await expect(frame.getByText('成员配置已更新', { exact: true })).toBeVisible();
  await button(frame.getByRole('dialog'), '核对更改').click();
  await button(frame, '保留我的修改').click();
  await expect(field(frame, '职责简介')).toHaveValue('用户确认的职责简介');
  await expect(field(frame, '职责指令')).toHaveValue('Astra 更新职责指令');
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.members.get(member.id).description)
    .toBe('用户确认的职责简介');
  expect(admin.configuration.members.get(member.id).instructions).toBe('Astra 更新职责指令');
});

test('放弃草稿前目标行消失不会误移其他成员', async ({ page, admin }, info) => {
  const members = admin.configuration.members;
  const [first, target, last] = ['编辑中', '待下移', '保留原位'].map((name, sortOrder) =>
    members.create(memberInput(name, { sortOrder })),
  );
  const host = await admin.open(page);
  const { frame } = host;
  const draft = field(frame, '职责简介');
  await button(frame, '编辑职位与简介').click();
  await draft.fill('尚未保存的简介');
  await openMore(frame, target.name + '更多操作', '下移');
  const discard = button(frame.getByRole('dialog'), '放弃更改');
  await expect(discard).toBeVisible();
  members.remove(target.id, target.revision);
  await expect(frame.getByText(target.name, { exact: true })).toHaveCount(0);
  await discard.click();
  await expect(frame.getByRole('alert')).toContainText('目标配置已删除');
  await expect(draft).toHaveValue('尚未保存的简介');
  expect(members.list()).toEqual([first, last]);
  expect(host.operations.some(({ args }) => args.command.action === 'moveMember')).toBe(false);
  await capture(host, info, '目标已删除-保留草稿和原顺序');
});

test('删除确认期间另一条对话修改成员，旧确认不能删除新版本', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('待核对的成员'));
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await openMore(frame, '成员更多操作', '删除成员');
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toContainText(member.name);
  const { connection, metadata } = await admin.model();
  const nextName = '其他对话保存的新名称';
  await connection.invoke(
    'team_member_update',
    {
      memberId: member.id,
      expectedRevision: member.revision,
      changes: { name: nextName },
    },
    metadata,
  );
  await expect(frame.locator('.admin-pane-heading h2')).toContainText(nextName, { timeout: 12000 });
  await expect(dialog).toContainText(member.name);
  await confirmDelete(frame, '删除成员');
  await expect(frame.getByRole('alert')).toHaveText(
    '成员未删除。目标配置已变更，请核对最新信息后重新确认删除。',
  );
  await expect(dialog).toBeHidden();
  await expect(frame.getByRole('heading', { name: nextName, exact: true })).toBeVisible();
  await expect(button(frame, '保存更改')).toBeDisabled();
  await capture(host, info, '18-拒绝删除新版本');
  const preserved = admin.configuration.members.get(member.id);
  expect(preserved.revision).toBe(member.revision + 1);
  expect(preserved.name).toBe(nextName);
  await openMore(frame, '成员更多操作', '删除成员');
  await expect(dialog).toContainText(nextName);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('提供方可以新增、检测、显示模型与关联成员，并保护有引用的配置', async ({
  page,
  admin,
}, info) => {
  const host = await admin.open(page);
  const { frame } = host;
  await providerTab(frame).click();
  await button(frame, '添加提供方').first().click();
  await field(frame, '名称').fill('Codex ACP 测试');
  await expect(frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await expect(frame.getByText(/@team/u)).toHaveCount(0);
  await select(frame, '类型', '本机 ACP');
  await field(frame, '启动程序').fill(process.execPath);
  await field(frame, '启动参数').fill('--api-key\nSYNTHETIC_EXAMPLE');
  await expect(button(frame, '保存更改')).toBeDisabled();
  await expect(frame.getByRole('alert')).toContainText('凭据');
  expect(host.operations.some(({ args }) => args.command.action === 'createProvider')).toBe(false);
  await field(frame, '启动参数').fill([admin.fixtureFile, 'normal', admin.trace].join('\n'));
  await expect(frame.getByRole('alert')).toHaveCount(0);
  await capture(host, info, '08-新增本地ACP提供方');
  await button(frame, '保存更改').click();
  const provider = await providerByName(admin, 'Codex ACP 测试');
  expect(provider.kind).toBe('acp');
  expect(provider.settings.entryPath).toBe(process.execPath);
  expect(provider.settings.args).toEqual([admin.fixtureFile, 'normal', admin.trace]);
  await expect(frame.locator('.teams-admin-fields__service')).toContainText('最近可用');
  await expect(frame.getByText('Small', { exact: true })).toBeVisible();
  const initialTrace = readFileSync(admin.trace, 'utf8').trim().split(/\r?\n/u).map(JSON.parse);
  expect(initialTrace.filter((message) => message.method === 'session/new')).toHaveLength(1);
  await button(frame, '重新检测').click();
  await expect(frame.getByRole('status').getByText('最近可用', { exact: true })).toBeVisible();
  expect(admin.traceExists()).toBe(true);
  await expect(frame.locator('.teams-admin-fields__service')).toContainText('握手成功');
  const handshake = readFileSync(admin.trace, 'utf8')
    .trim()
    .split(/\r?\n/u)
    .map(JSON.parse)
    .slice(initialTrace.length);
  expect(handshake.some((message) => message.method === 'initialize')).toBe(true);
  expect(handshake.some((message) => message.method === 'session/new')).toBe(false);
  await capture(host, info, '09-连接诊断');
  await button(frame, '刷新模型').click();
  await expect(frame.getByText('Small', { exact: true })).toBeVisible();
  await expect(frame.getByText('Large', { exact: true })).toBeVisible();
  const protocol = readFileSync(admin.trace, 'utf8').trim().split(/\r?\n/u).map(JSON.parse);
  expect(protocol.some((message) => message.method === 'session/new')).toBe(true);
  expect(protocol.some((message) => message.method === 'session/prompt')).toBe(false);
  await frame.getByText('Large', { exact: true }).scrollIntoViewIfNeeded();
  await capture(host, info, '09b-动态模型');
  await field(frame, '名称').fill('Codex ACP 本地');
  await expect(frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.provider.get(provider.id).name)
    .toBe('Codex ACP 本地');

  await memberTab(frame).click();
  await button(frame, '添加成员').last().click();
  await fillMember(frame, '本地成员');
  await select(frame, '提供方', 'Codex ACP 本地');
  await button(frame, '刷新模型').click();
  await select(frame, '模型', 'Small');
  await button(frame, '保存更改').click();
  const member = await memberByName(admin, '本地成员');
  expect(member.providerId).toBe(provider.id);
  await providerTab(frame).click();
  await frame.getByText('Codex ACP 本地', { exact: true }).first().click();
  await expect(button(frame, '本地成员').last()).toBeVisible();
  await openMore(frame, '提供方更多操作', '删除提供方');
  await expect(frame.getByRole('dialog')).toBeVisible();
  await capture(host, info, '10-提供方引用保护');
  await button(frame.getByRole('dialog'), '确定').click();
  expect(admin.configuration.provider.list().some((item) => item.id === provider.id)).toBe(true);

  await memberTab(frame).click();
  await openMember(frame, member.name);
  await openMore(frame, '成员更多操作', '删除成员');
  await confirmDelete(frame, '删除成员');
  await expect.poll(() => admin.configuration.members.list().length).toBe(0);
  await providerTab(frame).click();
  await frame.getByText('Codex ACP 本地', { exact: true }).first().click();
  await openMore(frame, '提供方更多操作', '删除提供方');
  await confirmDelete(frame, '删除提供方');
  await expect
    .poll(() => admin.configuration.provider.list().some((item) => item.id === provider.id))
    .toBe(false);
});

test('窄窗从目录进入，连接失败时保留配置，也能查到创建会话前的失败任务', async ({
  page,
  admin,
}, info) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const path = join(admin.directory, 'trusted-local-'.repeat(8) + 'missing-adapter.exe');
  const provider = admin.configuration.provider.create({
    name: '离线适配器',
    enabled: true,
    kind: 'acp',
    settings: {
      entryPath: path,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const member = admin.configuration.members.create(
    memberInput('离线检查员', { providerId: provider.id }),
  );
  const { connection, metadata } = await admin.model();
  const start = await connection.invoke(
    'team_start',
    request(member.id, 'offline', { title: '离线验证' }),
    metadata,
  );
  const result = await connection.invoke(
    'team_wait',
    { taskId: start.structuredContent.taskId },
    metadata,
  );
  expect(result.structuredContent.status).toBe('failed');
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(0);
  const host = await admin.open(page);
  const { frame } = host;
  await taskTab(frame).click();
  await openTask(frame, '离线验证');
  const failureMessage = result.structuredContent.errorMessage;
  expect(failureMessage).toBeTruthy();
  const taskError = frame
    .getByRole('article')
    .locator('header')
    .getByText(failureMessage, { exact: true });
  await expect(taskError).toBeVisible();
  await detailTab(frame, '任务要求').click();
  await expect(frame.getByText('配置模型', { exact: true })).toBeVisible();
  await detailTab(frame, '成员交付').click();
  await expect(frame.getByText('暂无交付', { exact: true })).toBeVisible();
  await expect(taskError).toBeVisible();
  await detailTab(frame, '验收记录').click();
  await frame.getByText('暂无验收结论', { exact: true }).scrollIntoViewIfNeeded();
  await expect(taskError).toBeVisible();
  await capture(host, info, '22-未建立会话时查看失败记录');
  await button(frame, '离线验证').click();
  await button(frame, '返回任务目录').click();
  await memberTab(frame).click();
  await openMember(frame, member.name);
  await button(frame, '返回目录').click();
  await expect(frame.locator('.admin-directory-target[aria-current="true"]')).toBeFocused();
  await providerTab(frame).click();
  await frame.getByText(provider.name, { exact: true }).first().click();
  await button(frame, '重新检测').click();
  const failure = frame.getByRole('status').filter({ hasText: '连接失败' });
  const models = frame.locator('.teams-admin-fields__section');
  const error = '请检查提供方的本机绝对路径和文件是否可用。';
  await expect(failure).toBeVisible();
  const launch = field(frame, '启动程序');
  await expect(launch).toHaveValue(path);
  await expect(launch).toBeEnabled();
  await expect(launch).not.toBeEditable();
  await expect(launch).toHaveAccessibleDescription(/已有会话或任务记录/);
  await expect
    .poll(() =>
      launch.evaluate(
        (element) =>
          element.scrollHeight <= element.clientHeight &&
          element.scrollWidth <= element.clientWidth,
      ),
    )
    .toBe(true);
  await field(frame, '名称').focus();
  await page.keyboard.press('Tab');
  await expect(launch).toBeFocused();
  await page.keyboard.press('ControlOrMeta+A');
  await capture(host, info, '22b-只读路径完整可选');
  expect(
    await launch.evaluate((element) =>
      element.value.slice(element.selectionStart, element.selectionEnd),
    ),
  ).toBe(path);
  await page.keyboard.press('Backspace');
  await expect(launch).toHaveValue(path);
  await expect(field(frame, '启动参数')).not.toBeEditable();

  await expect(failure).toContainText(error);
  await expect(failure).toContainText('恢复原路径的文件');
  await expect(failure).toContainText('添加提供方');
  await expect(failure).toContainText('复制成员');
  await expect(failure).toContainText('选择新提供方');
  await expect(models).not.toContainText(error);
  await failure.scrollIntoViewIfNeeded();
  await capture(host, info, '23-连接失败保留配置');
  await button(frame, '刷新模型').click();
  await expect(models).toContainText(error);
  await expect(failure).toContainText(error);
  await field(frame, '名称').fill('离线适配器待检查');
  await button(frame, '保存更改').click();
  const saved = await providerByName(admin, '离线适配器待检查');
  expect(saved.settings.entryPath).toBe(path);

  await button(frame, '重新检测').click();
  await expect(failure).toContainText(error);
  await expect(models).not.toContainText(error);
  await expect(launch).toHaveValue(path);
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(0);

  await button(frame, '返回目录').click();
  await button(frame, '添加提供方').first().click();
  await field(frame, '名称').fill('新本机适配器');
  await select(frame, '类型', '本机 ACP');
  await field(frame, '启动程序').fill(process.execPath);
  await field(frame, '启动参数').fill([admin.fixtureFile, 'normal', admin.trace].join('\n'));
  await button(frame, '保存更改').click();
  const replacement = await providerByName(admin, '新本机适配器');
  await button(frame, '重新检测').click();
  const ready = frame.getByRole('status').filter({ hasText: '最近可用' });
  await expect(ready).toContainText('握手成功');
  await expect(failure).toHaveCount(0);
  await capture(host, info, '24-新提供方握手成功');
  await memberTab(frame).click();
  await openMember(frame, member.name);
  await expect(frame.getByRole('combobox', { name: '提供方', exact: true })).toBeDisabled();
  await openMore(frame, '成员更多操作', '复制成员');
  await field(frame, '职位名称').fill('离线检查员新成员');
  await select(frame, '提供方', replacement.name);
  await button(frame, '刷新模型').click();
  await select(frame, '模型', 'Small');
  await button(frame, '保存更改').click();
  const recovered = await memberByName(admin, '离线检查员新成员');
  expect(recovered.id).not.toBe(member.id);
  expect(recovered.providerId).toBe(replacement.id);
  expect(recovered.modelId).toBe('model-small');
  expect(admin.configuration.members.get(member.id)).toEqual(member);
  expect(admin.configuration.provider.get(provider.id).settings).toEqual(saved.settings);
  await capture(host, info, '25-复制成员并使用新提供方');
  const accepted = await admin.delegate(recovered.id, admin.project, 'migration', 'accept', {
    title: '新成员恢复验证',
  });
  expect(accepted.status).toBe('accepted');
  expect(admin.configuration.members.bindings(recovered.id)).toHaveLength(1);
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(0);
  await taskTab(frame).click();
  await expect(batchTarget(frame, '新成员恢复验证')).toBeVisible();
  await openTask(frame, '离线验证');
  await detailTab(frame, '成员交付').click();
  await expect(frame.getByText('暂无交付', { exact: true })).toBeVisible();
  await detailTab(frame, '验收记录').click();
  await expect(frame.getByText('暂无验收结论', { exact: true })).toBeVisible();
  await expect(frame.getByRole('article').getByText('新成员恢复验证', { exact: true })).toHaveCount(
    0,
  );
  await capture(host, info, '26-原失败历史仍可读');
  await assertFits(host);
});

test('当前项目任务目录、验收详情及跨项目隔离，并保护已使用成员', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('历史核对员'));
  await admin.delegate(member.id, admin.project, 'review-ok', 'accept', {
    title: '本项目验收通过',
  });
  await admin.delegate(member.id, admin.project, 'review-rejected', 'reject', {
    title: '本项目验收未通过',
  });
  await admin.delegate(member.id, admin.other, 'outside-project', 'accept', {
    title: '其他项目专属记录',
  });
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(2);
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await expect(frame.getByText('所有项目共享', { exact: true })).toBeInViewport();
  await expect(frame.getByText(/@team/u)).toHaveCount(0);
  await expect(frame.getByText('项目会话', { exact: true })).toHaveCount(0);
  await capture(host, info, '11-成员档案不展示项目会话');
  await taskTab(frame).click();
  await expect(batchTarget(frame, '本项目验收通过')).toBeVisible();
  await expect(batchTarget(frame, '本项目验收未通过')).toBeVisible();
  await expect(batchTarget(frame, '其他项目专属记录')).toHaveCount(0);
  await expect(frame.getByText('项目乙', { exact: true })).toHaveCount(0);
  await capture(host, info, '12-项目内任务历史');
  await select(frame, '任务状态', '验收通过');
  await expect(batchTarget(frame, '本项目验收未通过')).toHaveCount(0);
  await openTask(frame, '本项目验收通过');
  await expect(detailTab(frame, '成员交付')).toHaveAttribute('aria-selected', 'true');
  await expect(frame.getByRole('article').getByText(/fixture:/u)).toBeVisible();
  await capture(host, info, '13-任务详情');
  await detailTab(frame, '验收记录').click();
  await expect(frame.getByText('已复核', { exact: true })).toBeVisible();
  await expect(frame.getByText('检查键盘焦点', { exact: true })).toBeVisible();
  await frame.getByText('检查键盘焦点', { exact: true }).scrollIntoViewIfNeeded();
  await capture(host, info, '13b-验收详情与逐项依据');
  await button(frame, '本项目验收通过').click();
  await memberTab(frame).click();
  await openMember(frame, member.name);
  await openMore(frame, '成员更多操作', '删除成员');
  await expect(frame.getByRole('dialog')).toBeVisible();
  await button(frame.getByRole('dialog'), '确定').click();
  expect(admin.configuration.members.get(member.id).id).toBe(member.id);
  await openMore(frame, '成员更多操作', '停用成员');
  await expect(frame.getByRole('dialog')).toContainText('所有项目');
  await confirmDelete(frame, '停用成员');
  await expect.poll(() => admin.configuration.members.get(member.id).enabled).toBe(false);
  expect(admin.configuration.members.bindings(member.id)).toHaveLength(2);
  await taskTab(frame).click();
  await openTask(frame, '本项目验收通过');
  await detailTab(frame, '验收记录').click();
  await expect(frame.getByText('检查键盘焦点', { exact: true })).toBeVisible();
  await capture(host, info, '14-停用后历史仍保留');
});

test('保留焦点和编辑草稿，同步宿主主题并适应窄窗和短窗', async ({ page, admin }, info) => {
  const member = admin.configuration.members.create(memberInput('界面验收员'));
  await page.setViewportSize({ width: 1220, height: 820 });
  const host = await admin.open(page);
  const { frame } = host;
  await openMember(frame, member.name);
  await memberTab(frame).focus();
  await page.keyboard.press('ArrowRight');
  await expect(providerTab(frame)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(providerTab(frame)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(memberTab(frame)).toBeFocused();
  await page.keyboard.press('Enter');
  await openMember(frame, member.name);
  await button(frame, '成员更多操作').focus();
  await page.keyboard.press('ArrowDown');
  await expect(frame.getByRole('menuitem', { name: '复制成员' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(frame.getByRole('menu')).toHaveCount(0);
  await button(frame, '编辑职位与简介').click();
  await field(frame, '职责简介').fill('保留未保存的输入');
  await providerTab(frame).click();
  await expect(frame.getByRole('dialog')).toBeVisible();
  await button(frame.getByRole('dialog'), '继续编辑').click();
  await expect(field(frame, '职责简介')).toHaveValue('保留未保存的输入');
  await expect(field(frame, '职责简介')).toBeFocused();
  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(field(frame, '职责简介')).toHaveValue('保留未保存的输入');
  await expect(field(frame, '职责简介')).toBeFocused();
  await capture(host, info, '15-暗色表单与键盘焦点');
  for (const viewport of [
    { width: 960, height: 720 },
    { width: 720, height: 720 },
    { width: 450, height: 720 },
    { width: 390, height: 720 },
    { width: 320, height: 720 },
    { width: 420, height: 345 },
  ]) {
    await page.setViewportSize(viewport);
    await assertFits(host);
    await expect(field(frame, '职责简介')).toHaveValue('保留未保存的输入');
    if (viewport.width === 390 || viewport.height === 345) {
      await capture(host, info, '16-暗色-' + viewport.width + 'x' + viewport.height);
    }
  }
  await page.evaluate(() => window.teamsHost.theme('light'));
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'light');
  await assertFits(host);
  await expect(field(frame, '职责简介')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(field(frame, '职责指令')).toBeFocused();
  await field(frame, '职责指令').fill('短窗中仍可滚动并编辑职责指令');
  await expect(field(frame, '职责指令')).toBeInViewport({ ratio: 1 });
  await expect(field(frame, '职责指令')).toBeFocused();
  await capture(host, info, '17-短窗可编辑');
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.members.get(member.id).description)
    .toBe('保留未保存的输入');
  expect(admin.configuration.members.get(member.id).instructions).toBe(
    '短窗中仍可滚动并编辑职责指令',
  );
  await capture(host, info, '17b-短窗可保存');
});
