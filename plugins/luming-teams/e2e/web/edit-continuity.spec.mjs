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
      expect(admin.configuration.members.get(admin.first.id)).toEqual(admin.first);
      expect(admin.configuration.provider.get(provider.id)).toEqual(provider);
    });
  }
}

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
