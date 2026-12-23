import { test, expect } from '@playwright/test';
import { createConfigurationStore } from '../../src/storage/configuration/store.ts';
import { memberInput } from '../../tests/support/member.mjs';
import { assertFits, capture, setupAdmin } from './support/admin.mjs';

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function select(frame, name) {
  return frame.getByRole('combobox', { name, exact: true });
}

for (const listed of [true, false]) {
  test(`${listed ? '完整目录' : '历史目录'}中同渠道同名模型的冲突核对显示不同 ID`, async ({
    context,
    page,
  }, info) => {
    const admin = await setupAdmin(context);
    try {
      const gateway = JSON.stringify(['research-gateway', 'deepseek-flash']);
      const preview = JSON.stringify(['research-gateway', 'deepseek-flash-preview']);
      const modelName = 'DeepSeek-V4.1-Flash';
      const { members } = admin.configuration;
      const member = members.create(memberInput('核对模型成员', { modelId: gateway }));
      const store = createConfigurationStore(admin.directory);
      const provider = store.getProvider(member.providerId);
      const at = Date.now();
      store.recordProbe(provider, {
        at,
        status: 'ready',
        discovery: true,
        options: [
          {
            id: 'model',
            currentValue: gateway,
            choices: [gateway, preview].map((value) => ({ value, name: modelName })),
          },
        ],
      });

      if (!listed) {
        store.recordProbe(provider, {
          at: at + 1,
          status: 'ready',
          discovery: true,
          options: [{ id: 'model', currentValue: '', choices: [] }],
        });
      }
      const host = await openMember(admin, page, member.name, 'reviewer-model', 'light');
      const { frame } = host;
      await frame.getByRole('textbox', { name: '职责指令' }).fill('本地职责修改');
      const remote = members.update(member.id, member.revision, { modelId: preview });
      await refreshCatalog(frame);
      const dialog = frame.getByRole('dialog');
      await button(dialog, '核对更改').click();
      const descriptions = dialog
        .locator('section')
        .filter({ has: frame.getByRole('heading', { name: '执行配置', exact: true }) })
        .locator('dd');
      await expect(descriptions).toHaveCount(2);
      await expect(descriptions.first()).toContainText(
        '模型：' + modelName + ' · research-gateway · deepseek-flash',
      );
      await expect(descriptions.last()).toContainText(
        '模型：' + modelName + ' · research-gateway · deepseek-flash-preview',
      );
      expect(await descriptions.first().innerText()).not.toBe(
        await descriptions.last().innerText(),
      );
      expect(admin.traceExists()).toBe(false);
      await capture(host, info, '同渠道模型冲突核对');
      await button(dialog, '采用最新配置').click();
      await expect(select(frame, '模型')).toHaveValue(preview);
      expect(members.get(member.id)).toEqual(remote);
    } finally {
      await admin.close(info);
    }
  });
}

async function openMember(admin, page, name, threadId, theme) {
  const host = await admin.open(page, { threadId, theme });
  await host.frame.getByText(name, { exact: true }).first().click();
  await expect(host.frame.getByRole('heading', { name, exact: true })).toBeVisible();
  return host;
}

async function refreshCatalog(frame) {
  await frame.locator('html').evaluate((node) => {
    node.ownerDocument.defaultView.dispatchEvent(new Event('focus'));
  });
}

test('核对期间仅新版本重置焦点与滚动，回车不能沿用旧版选择', async ({ context, page }, info) => {
  const admin = await setupAdmin(context);
  try {
    const { members } = admin.configuration;
    const member = members.create(memberInput('多方编辑'));
    const host = await openMember(admin, page, member.name, 'reviewer', 'dark');
    const { frame } = host;
    const local = '本地待核对的职责\n'.repeat(40).trim();
    await frame.getByRole('textbox', { name: '职责指令' }).fill(local);
    const second = members.update(member.id, member.revision, { description: '第二版简介' });
    await refreshCatalog(frame);
    const dialog = frame.getByRole('dialog');
    await button(dialog, '核对更改').click();
    const list = dialog.getByRole('region', { name: '配置差异' });
    await expect(list).toContainText('第二版简介');
    await expect(list).toBeFocused();
    await page.keyboard.press('End');
    await expect(list.getByText(member.instructions, { exact: true })).toBeInViewport();
    const keep = button(dialog, '保留我的修改');
    await keep.focus();
    const scrollTop = () => list.evaluate((node) => node.scrollTop);
    expect(await scrollTop()).toBeGreaterThan(0);

    await test.step('目录刷新时，当前成员的版本没变', async () => {
      members.create(memberInput('新增同事', { sortOrder: 20 }));
      await refreshCatalog(frame);
      await expect(frame.getByText('新增同事', { exact: true })).toBeVisible();
      await expect(keep).toBeFocused();
      expect(await scrollTop()).toBeGreaterThan(0);
      await expect(dialog).not.toContainText('请重新核对');
      await capture(host, info, '第二版仍停在保留我的修改');
    });

    const third = members.update(member.id, second.revision, { instructions: '第三版职责' });
    await refreshCatalog(frame);
    await expect(list).toContainText('第三版职责');
    await expect(dialog).toContainText('请重新核对');
    await expect(list).toBeFocused();
    expect(await scrollTop()).toBe(0);
    await page.keyboard.press('Enter');
    await expect(list).toBeFocused();
    expect(members.get(member.id)).toEqual(third);
    await capture(host, info, '第三版回到差异列表开头');
    await keep.click();
    await expect(dialog).toBeHidden();
    await button(frame, '保存更改').click();
    await expect
      .poll(() => members.get(member.id))
      .toMatchObject({
        revision: third.revision + 1,
        instructions: local,
        description: second.description,
      });
  } finally {
    await admin.close(info);
  }
});

for (const [field, input, visible] of [
  ['启动程序', 'https://sample:TEST_ONLY_SECRET@example.invalid/adapter', '--stdio'],
  ['启动参数', '--api-key\nTEST_ONLY_SECRET', JSON.stringify(process.execPath)],
]) {
  test(`冲突核对隐藏${field}中的明文凭据，保留其他字段和原草稿`, async ({
    context,
    page,
  }, info) => {
    const admin = await setupAdmin(context);
    try {
      const { provider } = admin.configuration;
      const record = provider.create({
        name: '示例适配器',
        kind: 'acp',
        enabled: true,
        settings: {
          entryPath: process.execPath,
          args: ['--stdio'],
          controlTimeoutMs: 15000,
          promptTimeoutMs: 180000,
        },
      });
      const host = await admin.open(page);
      const { frame } = host;
      await frame.getByRole('tab', { name: '提供方' }).click();
      await frame.getByText(record.name, { exact: true }).first().click();
      const textbox = frame.getByRole('textbox', { name: field, exact: true });
      await textbox.fill(input);
      await expect(button(frame, '保存更改')).toBeDisabled();
      const latest = provider.update(record.id, record.revision, { name: '远端新名称' });
      await refreshCatalog(frame);
      const dialog = frame.getByRole('dialog');
      await button(dialog, '核对更改').click();
      const draft = dialog.locator('section').filter({ hasText: '启动设置' }).locator('dd').first();
      await expect(draft).toContainText('已隐藏');
      await expect(draft).toContainText(visible);
      await expect(dialog).toContainText(latest.name);
      await expect(dialog).not.toContainText('TEST_ONLY_SECRET');
      await capture(host, info, field + '中的凭据已隐藏');
      await button(dialog, '保留我的修改').click();
      await expect(textbox).toHaveValue(input);
      await expect(button(frame, '保存更改')).toBeDisabled();
      expect(provider.get(record.id)).toEqual(latest);
    } finally {
      await admin.close(info);
    }
  });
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
        .toContain('提供方：Codex ACP（示例）\n模型：Large\n推理强度：沿用会话配置');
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
      await expect(select(reopened.frame, '模型').locator('option:checked')).toHaveText('Large');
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
