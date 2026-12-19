import { test, expect } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { setupAdmin } from './support/admin.mjs';

test('任务管理导航随窗口宽度切换方向及键盘操作', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const { frame } = await admin.open(page);
    const tabs = frame.getByRole('tablist', { name: '团队管理' });
    const members = tabs.getByRole('tab', { name: '成员', exact: true });
    const providers = tabs.getByRole('tab', { name: '提供方', exact: true });
    await expect(tabs).toHaveCSS('flex-direction', 'column');
    await expect(tabs).toHaveAttribute('aria-orientation', 'vertical');
    await members.focus();
    await members.press('ArrowDown');
    await expect(providers).toBeFocused();
    await providers.press('Enter');
    await expect(providers).toHaveAttribute('aria-selected', 'true');

    await page.setViewportSize({ width: 390, height: 720 });
    await expect(tabs).toHaveCSS('flex-direction', 'row');
    await expect(tabs).toHaveAttribute('aria-orientation', 'horizontal');
    await expect(providers).toBeFocused();
    await providers.press('ArrowLeft');
    await expect(members).toBeFocused();
    await members.press('Space');
    await expect(members).toHaveAttribute('aria-selected', 'true');
    await members.press('ArrowRight');
    await expect(providers).toBeFocused();
    await providers.press('Home');
    await expect(members).toBeFocused();

    await page.setViewportSize({ width: 1000, height: 700 });
    await expect(tabs).toHaveCSS('flex-direction', 'column');
    await expect(tabs).toHaveAttribute('aria-orientation', 'vertical');
    await expect(members).toBeFocused();
    await members.press('ArrowDown');
    await expect(providers).toBeFocused();
  } finally {
    await admin.close(info);
  }
});

test('键盘保存后保留反馈焦点并继续编辑', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const member = admin.configuration.members.create(memberInput('焦点测试员'));
    const { frame } = await admin.open(page);
    const name = frame.getByRole('textbox', { name: '职位名称', exact: true });
    const description = frame.getByRole('textbox', { name: '职责简介', exact: true });
    const save = frame.getByRole('button', { name: '保存更改', exact: true });
    const feedback = frame.locator('.admin-editor-note');
    await expect(name).toHaveValue(member.name);
    await description.fill('键盘提交后的焦点');
    await save.focus();
    await save.press('Enter');
    await expect(feedback).toHaveText('已保存更改');
    await expect(save).toBeDisabled();
    await expect(feedback).toBeFocused();
    expect(admin.configuration.members.get(member.id).description).toBe('键盘提交后的焦点');
    await feedback.press('Shift+Tab');
    await expect(frame.getByRole('button', { name: '狐狸', exact: true })).toBeFocused();
    await description.fill('继续修改');
    await page.waitForTimeout(4500);
    await expect(description).toBeFocused();
    await expect(description).toHaveValue('继续修改');
  } finally {
    await admin.close(info);
  }
});
