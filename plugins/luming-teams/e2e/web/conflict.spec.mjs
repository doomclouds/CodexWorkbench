import { test, expect } from '@playwright/test';
import { memberInput } from '../../tests/support/member.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function select(frame, name) {
  return frame.getByRole('combobox', { name, exact: true });
}

async function openMember(admin, page, name, threadId, theme) {
  const host = await admin.open(page, { threadId, theme });
  await host.frame.getByText(name, { exact: true }).first().click();
  await expect(host.frame.getByRole('heading', { name, exact: true })).toBeVisible();
  return host;
}

async function checkReview(host, info, readMember) {
  const saved = readMember();
  const { page, frame } = host;
  const dialog = frame.getByRole('dialog');
  const list = dialog.getByRole('region', { name: '配置差异' });
  for (const round of [1, 2]) {
    await test.step(`第 ${round} 次核对，连续按回车不替用户选择`, async () => {
      await button(round === 1 ? dialog : frame.getByRole('alert'), '核对更改').focus();
      await page.keyboard.press('Enter');
      await capture(host, info, '核对初始焦点-' + round);
      await page.keyboard.press('Enter');
      await expect(dialog).toBeVisible();
      await expect(list).toBeFocused();
      await expect(list).toBeInViewport({ ratio: 1 });
      expect(await list.evaluate((node) => node.scrollTop)).toBe(0);
      expect(await dialog.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
      for (const label of ['采用最新配置', '保留我的修改']) {
        await expect(button(dialog, label)).toBeInViewport({ ratio: 1 });
      }
      expect(readMember()).toEqual(saved);
    });

    if (round === 1) {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(frame.getByRole('textbox', { name: '职责指令' })).toHaveValue('甲的职责指令');
      await expect(select(frame, '推理强度')).toHaveValue('choice:max');
    }
  }
  await page.keyboard.press('End');
  await expect(list.getByText('甲的职责指令', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(list.getByText(saved.instructions, { exact: true })).toBeInViewport({ ratio: 1 });
  await capture(host, info, '键盘核对职责');
  await page.keyboard.press('Tab');
  await expect(button(dialog, '采用最新配置')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(dialog, '保留我的修改')).toBeFocused();
}

for (const [width, height, keep] of [
  [1000, 700, true],
  [390, 700, false],
  [420, 345, true],
]) {
  test(`${width}×${height} 两处编辑成员模型配置后${keep ? '保留我的修改' : '采用最新配置'}，完整保留所选组合`, async ({
    context,
    page,
  }, info) => {
    const admin = await setupAdmin(context);
    try {
      await page.setViewportSize({ width, height });
      const provider = admin.configuration.provider.create({
        kind: 'acp',
        name: 'Codex ACP（示例）',
        enabled: true,
        settings: {
          entryPath: process.execPath,
          args: [admin.fixtureFile, 'normal', admin.trace],
          controlTimeoutMs: 5000,
          promptTimeoutMs: 5000,
        },
      });
      const member = admin.configuration.members.create(memberInput('协作编辑员'));
      const mine = await openMember(
        admin,
        page,
        member.name,
        'editor-local',
        keep ? 'dark' : 'light',
      );
      const other = await openMember(
        admin,
        await admin.newPage(),
        member.name,
        'editor-remote',
        'light',
      );
      await page.bringToFront();
      const originalIcon = await button(mine.frame, '更换头像').locator('img').getAttribute('src');
      await button(mine.frame, '刷新模型').click();
      await select(mine.frame, '模型').selectOption({ label: 'Large' });
      await select(mine.frame, '推理强度').selectOption({ label: 'Max' });
      await mine.frame.getByRole('textbox', { name: '职责指令' }).fill('甲的职责指令');
      await capture(mine, info, '01-甲的本地组合');
      const discovers = () =>
        mine.operations.filter(({ args }) => args.command.action === 'discoverOptions').length;
      const previousDiscoverCount = discovers();

      await other.page.bringToFront();
      await select(other.frame, '提供方').selectOption({ label: provider.name });
      await button(other.frame, '刷新模型').click();
      await select(other.frame, '模型').selectOption({ label: 'Large' });
      await expect(select(other.frame, '推理强度').locator('option:checked')).toHaveText(
        '沿用会话配置',
      );
      await expect(
        select(other.frame, '推理强度').locator('option').filter({ hasText: 'Max' }),
      ).toHaveCount(0);
      await button(other.frame, '更换头像').click();
      const rabbit = button(other.frame.getByRole('group', { name: '成员头像' }), '兔子');
      const icon = await rabbit.locator('img').getAttribute('src');
      await rabbit.click();
      await expect(button(other.frame, '更换头像')).toBeFocused();
      await capture(other, info, '02-乙的最新组合');
      await button(other.frame, '保存更改').click();
      await expect
        .poll(() => admin.configuration.members.get(member.id).providerId)
        .toBe(provider.id);

      await page.bringToFront();
      const dialog = mine.frame.getByRole('dialog');
      await expect(dialog).toContainText('成员配置已更新', { timeout: 15000 });
      if (height === 345) {
        const readMember = () => admin.configuration.members.get(member.id);
        await checkReview(mine, info, readMember);
      } else {
        await button(dialog, '核对更改').click();
      }
      await capture(mine, info, '03-核对两份组合');
      await assertFits(mine);
      const comparison = await dialog.innerText();
      expect.soft(comparison).toContain('提供方、模型与推理强度');
      expect.soft(comparison).toContain('提供方：DeepSeek Harness\n模型：Large\n推理强度：Max');
      expect
        .soft(comparison)
        .toContain('提供方：Codex ACP（示例）\n模型：model-large\n推理强度：沿用会话配置');
      expect.soft(comparison).not.toContain(provider.id);
      expect(comparison).toContain(
        '3 项差异（执行配置、头像、职责指令）。采用最新配置会放弃你对执行配置、职责指令的修改。',
      );
      expect(comparison).not.toMatch(/whale|rabbit/u);
      const avatars = dialog.locator('section').filter({ hasText: '头像' });
      await expect(avatars.locator('dd')).toHaveText(['蓝鲸', '兔子']);
      const images = avatars.locator('img');
      await expect(images.first()).toHaveAttribute('src', originalIcon);
      await expect(images.last()).toHaveAttribute('src', icon);
      const sizes = await images.evaluateAll((nodes) =>
        nodes.map((node) => [node.width, node.height]),
      );
      expect(sizes[0]).toEqual(sizes[1]);
      expect(sizes[0][0]).toBeGreaterThan(0);

      await button(dialog, keep ? '保留我的修改' : '采用最新配置').click();
      const expected = {
        providerId: keep ? member.providerId : provider.id,
        modelId: 'model-large',
        reasoningEffort: keep ? 'max' : null,
        instructions: keep ? '甲的职责指令' : member.instructions,
        avatar: 'rabbit',
      };
      await expect(dialog).toBeHidden();
      expect.soft(await select(mine.frame, '提供方').inputValue()).toBe(expected.providerId);
      await expect(select(mine.frame, '模型')).toHaveValue(expected.modelId);
      await expect(select(mine.frame, '推理强度')).toHaveValue(keep ? 'choice:max' : 'inherit');
      await expect(mine.frame.getByRole('textbox', { name: '职责指令' })).toHaveValue(
        expected.instructions,
      );
      await expect(button(mine.frame, '更换头像').locator('img')).toHaveAttribute('src', icon);
      await capture(mine, info, '04-解决冲突后的表单');
      if (keep) {
        await button(mine.frame, '保存更改').click();
        await expect
          .poll(() => admin.configuration.members.get(member.id).revision)
          .toBe(member.revision + 2);
      } else {
        await expect(button(mine.frame, '保存更改')).toBeDisabled();
      }
      expect.soft(admin.configuration.members.get(member.id)).toMatchObject(expected);
      expect(discovers()).toBe(previousDiscoverCount);

      const reopened = await openMember(
        admin,
        await admin.newPage(),
        member.name,
        'editor-reopened',
        'light',
      );
      expect.soft(await select(reopened.frame, '提供方').inputValue()).toBe(expected.providerId);
      await expect(select(reopened.frame, '模型')).toHaveValue(expected.modelId);
      await expect(select(reopened.frame, '推理强度')).toHaveValue(keep ? 'choice:max' : 'inherit');
      expect(
        reopened.operations.some(({ args }) => args.command.action === 'discoverOptions'),
      ).toBe(false);
      await capture(reopened, info, '05-重新打开已保存组合');
    } finally {
      await admin.close(info);
    }
  });
}
