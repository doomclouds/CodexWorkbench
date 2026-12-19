import { expect, test as base } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { capture, setupAdmin } from './support/admin.mjs';

const test = base.extend({
  admin: async ({ context }, use, info) => {
    const admin = await setupAdmin(context);
    try {
      const members = admin.configuration.members;
      const first = members.create(memberInput('甲编辑员', { description: '校对术语' }));
      const second = members.create(
        memberInput('乙编辑员', { description: '核查引用', avatar: 'rabbit', sortOrder: 20 }),
      );
      await use({ ...admin, first, second });
    } finally {
      await admin.close(info);
    }
  },
});

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function field(frame, name) {
  return frame.getByRole('textbox', { name, exact: true });
}

function directoryItem(frame, section, name) {
  return frame
    .getByRole('list', { name: section, exact: true })
    .getByRole('button')
    .filter({ hasText: name });
}

async function escapeSwitch(page, frame, trigger) {
  const dialog = frame.getByRole('dialog');
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeVisible();
  await expect(trigger).toBeFocused();
}

const wide = { width: 691, height: 760 };
const narrow = { width: 690, height: 760 };
const phone = { width: 390, height: 740 };

for (const section of ['成员', '提供方']) {
  async function openEditor(admin, page) {
    await page.setViewportSize(wide);
    const host = await admin.open(page);
    const { frame } = host;
    const provider = admin.configuration.provider.get(admin.first.providerId);
    const member = section === '成员';
    if (!member) {
      await frame.getByRole('tab', { name: section }).click();
    }
    const item = directoryItem(frame, section, member ? admin.first.name : provider.name);
    const input = field(frame, member ? '职责指令' : '名称');
    const original = member ? admin.first.instructions : provider.name;
    await expect(input).toHaveValue(original);
    return { host, item, input, original, provider };
  }

  test(section + '默认预览未编辑时缩窄仍可浏览目录', async ({ page, admin }) => {
    const { item, input } = await openEditor(admin, page);
    await page.setViewportSize(narrow);
    await expect(item).toBeVisible();
    await expect(input).toBeHidden();
    await item.click();
    await expect(input).toBeVisible();
  });

  test('390px 取消添加' + section + '后焦点回到目录', async ({ page, admin }, info) => {
    await page.setViewportSize(phone);
    const host = await admin.open(page);
    const { frame } = host;
    const member = section === '成员';
    if (member) {
      await directoryItem(frame, section, admin.second.name).click();
      await button(frame, '返回目录').click();
    } else {
      await frame.getByRole('tab', { name: section }).click();
    }
    const list = frame.getByRole('list', { name: section, exact: true });
    await button(frame, '添加' + section).click();
    await expect(field(frame, member ? '职位名称' : '名称')).toBeFocused();
    await button(frame, '取消').click();
    await expect(list).toBeVisible();
    await expect(list.locator('[aria-current="true"]')).toBeFocused();
    await expect(frame.getByRole('main')).toBeHidden();
    await capture(host, info, '取消添加' + section + '后仍在目录');
  });

  for (const explicit of [false, true]) {
    const entry = explicit ? '先点目录再编辑' : '直接编辑默认项';
    test(section + entry + '，缩窄再展开保留选区和草稿', async ({ page, admin }, info) => {
      const { host, item, input, original, provider } = await openEditor(admin, page);
      const { frame } = host;
      if (explicit) {
        await item.click();
      }
      const prefix = section === '成员' ? '汇总术语' : '本地提供方';
      await input.fill(prefix + 'AB');
      await page.keyboard.press('End');
      await page.keyboard.press('Shift+ArrowLeft');

      await page.setViewportSize(narrow);
      await page.keyboard.press('x');
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(prefix + 'Ax');
      await expect(item).toBeHidden();
      if (!explicit) {
        await capture(host, info, section + '缩窄后按键替换选区');
      }

      await page.keyboard.press('ArrowLeft');
      await page.setViewportSize(wide);
      await expect(item).toBeVisible();
      await expect(input).toBeFocused();
      await page.keyboard.press('y');
      await expect(input).toHaveValue(prefix + 'Ayx');

      await page.setViewportSize(narrow);
      await escapeSwitch(page, frame, button(frame, '返回目录'));
      await expect(input).toHaveValue(prefix + 'Ayx');
      await button(frame, '取消').click();
      await expect(input).toHaveValue(original);
      await expect(
        frame.getByRole('heading', {
          name: section === '成员' ? admin.first.name : provider.name,
          exact: true,
        }),
      ).toBeFocused();
      expect(admin.configuration.members.get(admin.first.id)).toEqual(admin.first);
      expect(admin.configuration.provider.get(provider.id)).toEqual(provider);
    });
  }
}

test('继续编辑时展开高级配置并保留超时字段的选区', async ({ page, admin }, info) => {
  const host = await admin.open(page);
  const { frame } = host;
  await frame.getByRole('tab', { name: '提供方' }).click();
  const summary = frame.locator('summary').filter({ hasText: '高级配置' });
  await summary.click();
  const timeout = field(frame, '控制超时（秒）');
  await timeout.fill('25');
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowLeft');
  await summary.click();
  await expect(timeout).toBeHidden();
  await frame.getByRole('tab', { name: '成员' }).click();
  await button(frame.getByRole('dialog'), '继续编辑').click();
  await expect(timeout).toBeFocused();
  await page.keyboard.press('6');
  await expect(timeout).toHaveValue('26');
  await capture(host, info, '展开高级配置后替换选区');
});

test('确认切换时缩至 390px，Esc 回到可见的编辑字段', async ({ page, admin }, info) => {
  await page.setViewportSize(wide);
  const host = await admin.open(page);
  const { frame } = host;
  const input = field(frame, '职责指令');
  await input.fill('草稿仍在甲');
  const next = directoryItem(frame, '成员', admin.second.name);
  await next.click();
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.setViewportSize(phone);
  await expect(next).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('草稿仍在甲');
  await capture(host, info, '目录隐藏时 Esc 回到当前草稿');
});

test('职责修改后更换头像，继续编辑回到更换头像入口', async ({ page, admin }, info) => {
  const host = await admin.open(page);
  const { frame } = host;
  const input = field(frame, '职责指令');
  const avatar = button(frame, '更换头像');
  const dialog = frame.getByRole('dialog');
  await input.fill('先修改职责');
  await avatar.click();
  await button(dialog, '狐狸').click();
  await expect(avatar).toBeFocused();
  await directoryItem(frame, '成员', admin.second.name).click();
  await button(dialog, '继续编辑').click();
  await expect(avatar).toBeFocused();
  await expect(input).toHaveValue('先修改职责');
  await capture(host, info, '继续编辑回到刚修改的头像');
  await page.keyboard.press('Enter');
  await expect(button(dialog, '狐狸')).toBeFocused();
});

for (const resize of [false, true]) {
  const layout = resize ? '确认窗打开后缩窄' : '宽窗切换成员';
  test(layout + '，继续编辑后回车替换原选区，只保存甲的草稿', async ({ page, admin }, info) => {
    const { first, second, configuration } = admin;
    const host = await admin.open(page);
    const { frame } = host;
    const current = directoryItem(frame, '成员', first.name);
    const next = directoryItem(frame, '成员', second.name);
    const input = field(frame, '职责指令');
    const dialog = frame.getByRole('dialog');
    const draft = '汇总术语。X复核';
    const edited = '汇总术语。\n复核';
    if (!resize) {
      await current.click();
    }
    await input.fill(draft);
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    if (!resize) {
      await current.click();
      await expect(dialog).toBeHidden();
      await expect(input).toHaveValue(draft);
    }
    await next.click();
    await expect(dialog).toBeVisible();
    if (resize) {
      await page.setViewportSize(narrow);
      await capture(host, info, '缩窄时仍等待确认切换成员');
    }
    await button(dialog, '继续编辑').click();
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Enter');
    await capture(host, info, '继续编辑后按回车');
    await expect(dialog).toBeHidden();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(edited);
    await escapeSwitch(page, frame, resize ? button(frame, '返回目录') : next);
    await expect(input).toHaveValue(edited);
    expect(configuration.members.get(first.id)).toEqual(first);

    await button(frame, '保存更改').click();
    await expect.poll(() => configuration.members.get(first.id).instructions).toBe(edited);
    const reopened = await admin.open(await admin.newPage(), { threadId: 'reopen' });
    await expect(field(reopened.frame, '职责指令')).toHaveValue(edited);
    expect(configuration.members.get(second.id)).toEqual(second);
  });
}
