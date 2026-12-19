import { test, expect } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

const longName = '跨平台桌面应用无障碍及视觉一致性复核工程师';
const shortName = '界面验收员';

function field(frame, name) {
  return frame.getByRole('textbox', { name, exact: true });
}

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

async function openMember(frame, name) {
  await frame.locator('.admin-directory-target').filter({ hasText: name }).click();
  await expect(frame.getByRole('heading', { name, exact: true })).toBeVisible();
}

async function setTheme(host, theme) {
  await host.page.evaluate((value) => window.teamsHost.theme(value), theme);
  await expect(host.frame.locator('html')).toHaveAttribute('data-theme', theme);
}

async function measure(host, info, label) {
  const measurement = await host.frame.locator('.admin-editor').evaluate((editor) => {
    const pane = editor.querySelector('.admin-pane-scroll');
    const heading = editor.querySelector('.admin-pane-heading');
    const title = heading.querySelector('h2');
    const avatar = heading.querySelector('.teams-ui-avatar');
    const enabled = heading.querySelector('.teams-ui-checkbox');
    const menu = heading.querySelector('.teams-ui-menu-trigger');
    const field = pane.querySelector('.teams-ui-input');
    const footer = editor.querySelector('.admin-editor-footer');
    const rect = (element) => element.getBoundingClientRect().toJSON();
    const range = title.ownerDocument.createRange();
    range.selectNodeContents(title);
    const titleLines = Array.from(range.getClientRects(), (line) => line.toJSON());

    return {
      pane: rect(pane),
      heading: rect(heading),
      title: rect(title),
      titleLines,
      avatar: rect(avatar),
      enabled: rect(enabled),
      menu: rect(menu),
      field: rect(field),
      footer: rect(footer),
      lineHeight: parseFloat(getComputedStyle(title).lineHeight),
      scrollTop: pane.scrollTop,
      scrollWidth: pane.scrollWidth,
      clientWidth: pane.clientWidth,
    };
  });
  await info.attach(label + '-测量', {
    body: JSON.stringify(measurement, null, 2),
    contentType: 'application/json',
  });
  await capture(host, info, label);

  return measurement;
}

function expectReadableHeading(measurement) {
  const { pane, heading, title, titleLines, avatar, enabled, menu, footer, field } = measurement;
  expect.soft(titleLines.length).toBeGreaterThan(0);
  expect.soft(title.top).toBeGreaterThanOrEqual(pane.top);
  expect.soft(title.bottom).toBeLessThanOrEqual(footer.top);
  expect.soft(field.top).toBeGreaterThan(heading.bottom);
  expect.soft(measurement.scrollWidth).toBeLessThanOrEqual(measurement.clientWidth);
  for (const control of [avatar, enabled, menu]) {
    expect.soft(control.left).toBeGreaterThanOrEqual(heading.left);
    expect.soft(control.right).toBeLessThanOrEqual(heading.right);
    expect.soft(control.top).toBeGreaterThanOrEqual(pane.top);
    expect.soft(control.bottom).toBeLessThanOrEqual(pane.bottom);
  }
  for (const line of titleLines) {
    expect.soft(line.left).toBeGreaterThanOrEqual(heading.left - 1);
    expect.soft(line.right).toBeLessThanOrEqual(heading.right + 1);
    for (const control of [avatar, enabled, menu]) {
      const overlaps =
        line.left < control.right &&
        line.right > control.left &&
        line.top < control.bottom &&
        line.bottom > control.top;
      expect.soft(overlaps).toBe(false);
    }
  }
}

async function expectReadableDirectory(tabs, directory) {
  const tabHeights = await tabs
    .getByRole('tab')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect.soft(tabHeights[1]).toBe(tabHeights[0]);
  const rowLines = await directory.getByText(longName, { exact: true }).evaluate((name) => {
    const text = name.ownerDocument.createRange();
    text.selectNodeContents(name);
    return text.getClientRects().length;
  });
  expect.soft(rowLines).toBeLessThanOrEqual(4);
}

function expectFieldInView(measurement) {
  expect.soft(measurement.field.top).toBeGreaterThanOrEqual(measurement.pane.top);
  expect.soft(measurement.field.bottom).toBeLessThanOrEqual(measurement.pane.bottom);
}

test('长职位名跨越 690/691px 断点时保持可读，字段和草稿可用', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    admin.configuration.members.create(memberInput(longName));
    await page.setViewportSize({ width: 690, height: 700 });
    const host = await admin.open(page);
    const { frame } = host;
    await openMember(frame, longName);
    await field(frame, '职责指令').fill('跨断点保留的草稿');
    await field(frame, '职责指令').press('Control+Home');
    const tabs = frame.getByRole('tablist', { name: '团队管理' });
    const back = button(frame, '返回目录');
    const directory = frame.locator('.admin-directory');
    for (const theme of ['light', 'dark']) {
      await setTheme(host, theme);
      const measured = [];
      const widths = [690, 691, 960, 320, 690];
      for (const [index, width] of widths.entries()) {
        const suffix = index === widths.length - 1 ? '-返回' : '';
        const layout = await test.step(`${theme} ${width}×700${suffix}`, async () => {
          await page.setViewportSize({ width, height: 700 });
          await expect(tabs).toHaveAttribute(
            'aria-orientation',
            width <= 690 ? 'horizontal' : 'vertical',
          );

          if (width <= 690) {
            await expect(directory).toBeHidden();
            await expect(back).toBeVisible();
          } else {
            await expect(directory).toBeVisible();
            await expect(back).toBeHidden();
            await expectReadableDirectory(tabs, directory);
          }
          await expect(frame.getByRole('heading', { name: longName, exact: true })).toBeVisible();
          await expect(field(frame, '职责指令')).toHaveValue('跨断点保留的草稿');
          const layout = await measure(host, info, `${theme}-${width}x700${suffix}`);
          expectReadableHeading(layout);
          expectFieldInView(layout);
          await assertFits(host);

          return layout;
        });
        measured.push(layout);
      }
      const [narrow, wide] = measured;
      expect.soft(wide.title.height / wide.lineHeight).toBeLessThanOrEqual(3.1);
      expect.soft(wide.field.top - narrow.field.top).toBeLessThanOrEqual(48);
    }
    const avatars = frame.getByRole('group', { name: '成员头像' });
    await page.setViewportSize({ width: 320, height: 700 });
    await button(frame, '更换头像').click();
    await button(avatars, '小熊').click();
    await button(frame, '更换头像').click();
    await expect(button(avatars, '小熊')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(button(frame, '保存更改')).toBeEnabled();
    await capture(host, info, '320-头像和可用的保存操作');
    await button(frame, '保存更改').click();
    await expect(frame.getByRole('status').getByText('已保存更改', { exact: true })).toBeVisible();
  } finally {
    await admin.close(info);
  }
});

test('420×345 短窗首字段完整可见，长名称和表单末端可访问', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    admin.configuration.members.create(memberInput(shortName));
    const longMember = admin.configuration.members.create(memberInput(longName));
    await page.setViewportSize({ width: 420, height: 345 });
    const host = await admin.open(page);
    const { frame } = host;
    for (const theme of ['light', 'dark']) {
      await setTheme(host, theme);
      await openMember(frame, shortName);
      const short = await measure(host, info, `${theme}-420x345-短名称`);
      expectReadableHeading(short);
      expectFieldInView(short);
      await expect(button(frame, '编辑职位与简介')).toBeInViewport({ ratio: 1 });
      const name = field(frame, '职位名称');
      await button(frame, '编辑职位与简介').click();
      await expect(name).toBeFocused();
      expectFieldInView(await measure(host, info, `${theme}-420x345-编辑短名称`));
      await page.keyboard.press('Tab');
      await expect(field(frame, '职责简介')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(field(frame, '职责指令')).toBeFocused();
      await expect(field(frame, '职责指令')).toBeInViewport({ ratio: 1 });
      await capture(host, info, `${theme}-420x345-连续键盘到达职责`);
      await button(frame, '返回目录').click();
      await openMember(frame, longName);
      const long = await measure(host, info, `${theme}-420x345-长名称`);
      expectReadableHeading(long);
      await button(frame, '编辑职位与简介').click();
      await expect(name).toBeFocused();
      const focused = await measure(host, info, `${theme}-420x345-名称焦点`);
      expectFieldInView(focused);
      await assertFits(host);
      await button(frame, '返回目录').click();
    }
    await openMember(frame, longName);
    const instructions = field(frame, '职责指令');
    await instructions.fill('在短窗编辑最后一个文本字段。');
    await instructions.scrollIntoViewIfNeeded();
    await expect(instructions).toBeFocused();
    const bottom = await instructions.boundingBox();
    const scroll = await frame.locator('.admin-pane-scroll').boundingBox();
    expect(bottom.y).toBeGreaterThanOrEqual(scroll.y - 1);
    expect(bottom.y + bottom.height).toBeLessThanOrEqual(scroll.y + scroll.height + 1);
    await button(frame, '更换头像').click();
    const bear = button(frame.getByRole('dialog'), '小熊');
    const src = await bear.locator('img').getAttribute('src');
    await bear.click();
    await expect(button(frame, '更换头像').locator('img')).toHaveAttribute('src', src);
    await capture(host, info, '420x345-头像和可用的保存操作');
    await button(frame, '保存更改').click();
    await expect
      .poll(() => admin.configuration.members.get(longMember.id).instructions)
      .toBe('在短窗编辑最后一个文本字段。');
    expect(admin.configuration.members.get(longMember.id).avatar).toBe('bear');
  } finally {
    await admin.close(info);
  }
});
