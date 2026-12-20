import { readFileSync } from 'node:fs';
import { expect, test as base } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { capture, setupAdmin } from './support/admin.mjs';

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

function field(frame, name) {
  return frame.getByRole('textbox', { name, exact: true });
}

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

async function openEditor(frame, name, label) {
  await frame.locator('.admin-directory-target').getByText(name, { exact: true }).click();
  if (label === '职位名称') {
    await button(frame, '编辑职位与简介').click();
  }
  await expect(field(frame, label)).toHaveValue(name);
  await expect(field(frame, label)).toBeEditable();
}

async function fieldPosition(frame, label) {
  const scrollTop = await frame.locator('.admin-pane-scroll').evaluate((pane) => pane.scrollTop);
  const bounds = await field(frame, label).boundingBox();
  return { label, scrollTop, y: bounds.y };
}

async function expectVisibleFailure(host, info, message, scrollBefore, evidence) {
  const { frame } = host;
  const footer = frame.locator('.admin-editor-footer');
  const reason = frame.getByText(message, { exact: true });
  await expect(reason.first()).toBeAttached();

  const measurements = {
    scrollBefore,
    scrollAfter: await fieldPosition(frame, scrollBefore.label),
    errors: await reason.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().toJSON()),
    ),
    footer: await footer.boundingBox(),
  };
  await info.attach(evidence + '-测量', {
    body: JSON.stringify(measurements, null, 2),
    contentType: 'application/json',
  });
  await capture(host, info, evidence);

  await expect(footer.getByText(message, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(button(footer, '保存更改')).toBeInViewport({ ratio: 1 });
  await expect(button(footer, '保存更改')).toBeEnabled();
  const fieldShift = Math.abs(measurements.scrollAfter.y - scrollBefore.y);
  expect(fieldShift, '显示重名提示时编辑中的字段应保持原位').toBeLessThanOrEqual(1);
}

async function locateName(host, info, label, message) {
  const { frame, page } = host;
  const locate = button(frame, '定位' + label);
  await expect(locate).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  await expect(locate).toBeFocused();
  await page.keyboard.press('Enter');

  const name = field(frame, label);
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport({ ratio: 1 });
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription(/已存在同名/);
  await expect(frame.getByRole('alert')).toHaveCount(1);
  await expect(frame.locator('.admin-pane-scroll').getByRole('alert')).toBeInViewport({ ratio: 1 });
  await capture(host, info, message);
}

async function expectSaved({ frame, page }, errorMessage, locateLabel) {
  await expect(frame.locator('input[aria-invalid="true"]')).toHaveCount(0);
  await button(frame, '保存更改').focus();
  await page.keyboard.press('Enter');
  await expect(frame.getByText('已保存更改', { exact: true })).toBeInViewport();
  await expect(frame.getByRole('status').filter({ hasText: '已保存更改' })).toBeFocused();
  await expect(button(frame, '保存更改')).toBeDisabled();
  await expect(frame.getByText(errorMessage, { exact: true })).toHaveCount(0);
  await expect(button(frame, locateLabel)).toHaveCount(0);
}

test('420×345 成员重名保存失败可见，键盘定位名称后保存并重开', async ({ page, admin }, info) => {
  const first = admin.configuration.members.create(memberInput('前端工程师'));
  const second = admin.configuration.members.create(memberInput('测试工程师', { sortOrder: 20 }));
  const description = '验证项目交互与保存行为';
  const instructions = '核对失败原因、键盘焦点和保存后重开内容。';
  const correctedName = '验收工程师';
  const errorMessage = '已存在同名成员，请换一个职位名。';
  await page.setViewportSize({ width: 420, height: 345 });
  const host = await admin.open(page);
  const { frame } = host;

  await openEditor(frame, second.name, '职位名称');
  await field(frame, '职位名称').fill(first.name);
  await field(frame, '职责简介').fill(description);
  await field(frame, '职责指令').fill(instructions);
  await field(frame, '职责指令').evaluate((input) => input.scrollIntoView({ block: 'start' }));
  await expect(field(frame, '职责指令')).toBeFocused();
  await expect(field(frame, '职责指令')).toBeInViewport({ ratio: 0.98 });
  await expect(field(frame, '职位名称')).not.toBeInViewport();
  const scrollBefore = await fieldPosition(frame, '职责指令');
  expect(scrollBefore.scrollTop).toBeGreaterThan(0);
  await capture(host, info, '成员-在末尾编辑职责指令');

  await button(frame, '保存更改').click();
  await expectVisibleFailure(host, info, errorMessage, scrollBefore, '成员-重名保存失败');
  await expect(field(frame, '职位名称')).toHaveValue(first.name);
  await expect(field(frame, '职责简介')).toHaveValue(description);
  await expect(field(frame, '职责指令')).toHaveValue(instructions);
  expect(admin.configuration.members.get(first.id)).toEqual(first);
  expect(admin.configuration.members.get(second.id)).toEqual(second);

  await locateName(host, info, '职位名称', '成员-键盘定位职位名称');
  await field(frame, '职位名称').fill(correctedName);
  await expectSaved(host, errorMessage, '定位职位名称');
  await capture(host, info, '成员-更正后成功保存');
  expect(admin.configuration.members.get(second.id)).toMatchObject({
    name: correctedName,
    description,
    instructions,
  });
  expect(admin.configuration.members.get(first.id)).toEqual(first);

  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 420, height: 345 });
  const reopened = await admin.open(reopenedPage, { threadId: 'reopened-member' });
  await openEditor(reopened.frame, correctedName, '职位名称');
  await expect(field(reopened.frame, '职责简介')).toHaveValue(description);
  await expect(field(reopened.frame, '职责指令')).toHaveValue(instructions);
  await field(reopened.frame, '职责指令').scrollIntoViewIfNeeded();
  await expect(reopened.frame.getByText(errorMessage, { exact: true })).toHaveCount(0);
  await capture(reopened, info, '成员-重开后保留已保存职责');
  expect(admin.traceExists()).toBe(false);
});

test('420×345 提供方重名保存失败可见，键盘定位名称后保存并重开', async ({ page, admin }, info) => {
  const first = admin.configuration.provider.get('deepseek-harness');
  const second = admin.configuration.provider.create({
    name: '本机验收适配器',
    kind: 'acp',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile, 'normal', admin.trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const timeoutLabel = '任务超时（秒）';
  const correctedName = '本机复核适配器';
  const errorMessage = '已存在同名提供方，请换一个名称。';
  await page.setViewportSize({ width: 420, height: 345 });
  const host = await admin.open(page);
  const { frame } = host;
  await frame.getByRole('tab', { name: '提供方' }).click();
  await openEditor(frame, second.name, '名称');
  await field(frame, '名称').fill(first.name);
  await frame.getByText('高级配置', { exact: true }).click();
  await field(frame, timeoutLabel).fill('15');
  await field(frame, timeoutLabel).scrollIntoViewIfNeeded();
  await expect(field(frame, timeoutLabel)).toBeFocused();
  await expect(field(frame, timeoutLabel)).toBeInViewport({ ratio: 1 });
  await expect(field(frame, '名称')).not.toBeInViewport();
  const scrollBefore = await fieldPosition(frame, timeoutLabel);
  expect(scrollBefore.scrollTop).toBeGreaterThan(0);
  await capture(host, info, '提供方-在末尾编辑任务超时');

  await button(frame, '保存更改').focus();
  await page.keyboard.press('Enter');
  await expectVisibleFailure(host, info, errorMessage, scrollBefore, '提供方-重名保存失败');
  await expect(field(frame, '名称')).toHaveValue(first.name);
  await expect(field(frame, timeoutLabel)).toHaveValue('15');
  expect(admin.configuration.provider.get(first.id)).toEqual(first);
  expect(admin.configuration.provider.get(second.id)).toEqual(second);

  await locateName(host, info, '名称', '提供方-键盘定位名称');
  await field(frame, '名称').fill(correctedName);
  await expectSaved(host, errorMessage, '定位名称');
  await expect(frame.locator('.teams-admin-fields__service')).toContainText('最近可用');
  const afterSave = readFileSync(admin.trace, 'utf8');
  const messages = afterSave.trim().split(/\r?\n/u).map(JSON.parse);
  expect(messages.some((entry) => entry.method === 'session/new')).toBe(true);
  expect(messages.some((entry) => entry.method === 'session/prompt')).toBe(false);
  await capture(host, info, '提供方-更正后成功保存');
  expect(admin.configuration.provider.get(second.id)).toMatchObject({
    name: correctedName,
    settings: { ...second.settings, promptTimeoutMs: 15000 },
  });
  expect(admin.configuration.provider.get(first.id)).toEqual(first);

  const reopenedPage = await admin.newPage();
  await reopenedPage.setViewportSize({ width: 420, height: 345 });
  const reopened = await admin.open(reopenedPage, { threadId: 'reopened-provider' });
  await reopened.frame.getByRole('tab', { name: '提供方' }).click();
  await openEditor(reopened.frame, correctedName, '名称');
  await reopened.frame.getByText('高级配置', { exact: true }).click();
  await expect(field(reopened.frame, timeoutLabel)).toHaveValue('15');
  await field(reopened.frame, timeoutLabel).scrollIntoViewIfNeeded();
  await expect(reopened.frame.getByText(errorMessage, { exact: true })).toHaveCount(0);
  await capture(reopened, info, '提供方-重开后保留任务超时');
  await expect(reopened.frame.locator('.teams-admin-fields__service')).toContainText('最近可用');
  expect(readFileSync(admin.trace, 'utf8')).toBe(afterSave);
});
