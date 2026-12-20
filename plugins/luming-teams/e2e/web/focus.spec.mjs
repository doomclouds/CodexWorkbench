import { test, expect } from '@playwright/test';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { memberInput } from '../../tests/support/member.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
import { capture, setupAdmin } from './support/admin.mjs';

function gatedDiscovery(admin) {
  const provider = admin.configuration.provider.get('deepseek-harness');
  const gate = join(admin.directory, 'discovery-gate');
  const entryPath = join(admin.directory, 'gated-acp-agent.mjs');
  writeFileSync(
    entryPath,
    'process.env.LUMING_ACP_FIXTURE_PHASE_TRACE = ' +
      JSON.stringify(gate) +
      '; await import(' +
      JSON.stringify(pathToFileURL(admin.fixtureFile).href) +
      ');\n',
  );
  writeFileSync(gate + '.initialize', '');
  writeFileSync(gate + '.prompt', '');
  admin.configuration.provider.update(provider.id, provider.revision, {
    settings: { ...provider.settings, entryPath },
  });

  return {
    release: () => writeFileSync(gate + '.open', ''),
    hold: () => rmSync(gate + '.open', { force: true }),
  };
}

test('成员模型刷新后键盘连续选择模型与推理强度', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  const gate = gatedDiscovery(admin);
  try {
    const host = await admin.open(page);
    const { frame } = host;
    const provider = frame.getByRole('combobox', { name: '提供方', exact: true });
    const refresh = frame.getByRole('button', { name: '刷新模型', exact: true });
    const model = frame.getByRole('combobox', { name: '模型', exact: true });
    const effort = frame.getByRole('combobox', { name: '推理强度', exact: true });
    await frame.getByRole('button', { name: '添加成员', exact: true }).last().click();
    await expect(model.locator('option:checked')).toHaveText('请刷新并选择模型');
    await expect(model).toBeDisabled();
    await provider.focus();
    await page.keyboard.press('Tab');
    await expect(refresh).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    await capture(host, info, '键盘刷新等待模型');
    await expect.soft(refresh).toBeFocused({ timeout: 500 });
    await page.keyboard.press('Enter');
    gate.release();
    await expect(model).toBeEnabled();
    await capture(host, info, '模型列表已可选');
    await expect.soft(model.locator('option:checked')).toHaveText('请选择模型', { timeout: 500 });
    await expect(model).toHaveValue('');
    await expect(model).toBeFocused();

    gate.hold();
    await page.keyboard.press('ArrowDown');
    await expect(model).toHaveValue('model-small');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    await expect(model).toBeFocused();
    await capture(host, info, '键盘选择模型后读取推理选项');
    await page.keyboard.press('ArrowDown');
    await expect(model).toHaveValue('model-small');
    gate.release();
    await expect(effort).toBeEnabled();
    await expect(model).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(refresh).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(effort).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(effort).toHaveValue('choice:medium');
    await capture(host, info, '完成键盘模型与推理选择');
    const discoveries = host.operations.filter(
      ({ args }) => args.command.action === 'discoverOptions',
    );
    expect(discoveries).toHaveLength(2);
  } finally {
    gate.release();
    await admin.close(info);
  }
});

test('成员模型慢刷新完成不抢正在编辑的职责指令焦点', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  const gate = gatedDiscovery(admin);
  try {
    const host = await admin.open(page, { theme: 'dark' });
    const { frame } = host;
    const provider = frame.getByRole('combobox', { name: '提供方', exact: true });
    const refresh = frame.getByRole('button', { name: '刷新模型', exact: true });
    const model = frame.getByRole('combobox', { name: '模型', exact: true });
    const instructions = frame.getByRole('textbox', { name: '职责指令', exact: true });
    await frame.getByRole('button', { name: '添加成员', exact: true }).last().click();
    await provider.focus();
    await page.keyboard.press('Tab');
    await expect(refresh).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Shift+Tab');
    await expect(provider).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(frame.getByRole('button', { name: '查看提供方' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(instructions).toBeFocused();
    await page.keyboard.type('继续编辑职责');
    gate.release();
    await expect(model).toBeEnabled();
    await expect(model).toHaveValue('');
    await expect(instructions).toBeFocused();
    await expect(instructions).toHaveValue('继续编辑职责');
    await capture(host, info, '暗色慢刷新保留职责指令焦点');
  } finally {
    gate.release();
    await admin.close(info);
  }
});

test('成员模型旧刷新完成不改变新选中成员及焦点', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  const gate = gatedDiscovery(admin);
  try {
    const first = admin.configuration.members.create(memberInput('原成员'));
    const second = admin.configuration.members.create(
      memberInput('目标成员', { modelId: 'model-large', reasoningEffort: 'high' }),
    );
    const host = await admin.open(page);
    const { frame } = host;
    const name = frame.getByRole('textbox', { name: '职位名称', exact: true });
    const refresh = frame.getByRole('button', { name: '刷新模型', exact: true });
    const model = frame.getByRole('combobox', { name: '模型', exact: true });
    const effort = frame.getByRole('combobox', { name: '推理强度', exact: true });
    await frame.getByText(first.name, { exact: true }).first().click();
    await expect(frame.getByRole('heading', { name: first.name, exact: true })).toBeVisible();
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    await frame.getByText(second.name, { exact: true }).first().click();
    await frame.getByRole('button', { name: '编辑职位与简介' }).click();
    await expect(name).toHaveValue(second.name);
    await expect(name).toBeFocused();
    gate.release();
    await expect(model).toBeEnabled();
    await expect(model).toHaveValue('model-large');
    await expect(effort).toHaveValue('choice:high');
    await expect(name).toBeFocused();
    await expect(refresh).not.toHaveAttribute('aria-busy', 'true');
    const discoveries = host.operations.filter(
      ({ args }) => args.command.action === 'discoverOptions',
    );
    expect(discoveries).toHaveLength(1);
    await capture(host, info, '旧刷新完成保留新选中成员及焦点');
  } finally {
    gate.release();
    await admin.close(info);
  }
});

test('成员模型已有值刷新与切换推理选项时保持键盘焦点', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  const gate = gatedDiscovery(admin);
  try {
    const member = admin.configuration.members.create(
      memberInput('现有成员', { modelId: 'model-large', reasoningEffort: 'max' }),
    );
    const host = await admin.open(page);
    const { frame } = host;
    const refresh = frame.getByRole('button', { name: '刷新模型', exact: true });
    const model = frame.getByRole('combobox', { name: '模型', exact: true });
    const effort = frame.getByRole('combobox', { name: '推理强度', exact: true });
    await expect(frame.getByRole('heading', { name: member.name, exact: true })).toBeVisible();
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    gate.release();
    await expect(effort).toBeEnabled();
    await expect(model).toHaveValue('model-large');
    await expect(effort).toHaveValue('choice:max');
    await expect.soft(refresh).toBeFocused({ timeout: 500 });
    await model.focus();
    gate.hold();
    await page.keyboard.press('ArrowUp');
    await expect(model).toHaveValue('model-small');
    await expect(refresh).toHaveAttribute('aria-busy', 'true');
    const save = frame.getByRole('button', { name: '保存更改' });
    await expect.soft(save).toBeDisabled({ timeout: 500 });
    await capture(host, info, '已有模型切换时正在读取推理选项');
    await expect.soft(model).toBeFocused({ timeout: 500 });
    gate.release();
    await expect(effort).toBeEnabled();
    await expect(model).toBeFocused();
    await expect(effort).toHaveValue('choice:max');
    await expect(save).toBeDisabled();
    await expect(effort).toHaveAttribute('aria-invalid', 'true');
    await expect(effort).toHaveAccessibleDescription(/重新选择/);
    await capture(host, info, '已有推理值待核对且模型仍聚焦');
    expect(admin.configuration.members.get(member.id)).toEqual(member);
    await effort.selectOption({ label: 'High' });
    await expect(effort).not.toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeEnabled();
    await save.click();
    await expect(frame.getByText('已保存更改', { exact: true })).toBeVisible();
    const reopened = await admin.open(await admin.newPage(), { threadId: 'after-effort-choice' });
    await expect(reopened.frame.getByRole('combobox', { name: '模型', exact: true })).toHaveValue(
      'model-small',
    );
    await expect(reopened.frame.getByRole('combobox', { name: '推理强度' })).toHaveValue(
      'choice:high',
    );
    await capture(reopened, info, '更正强度保存后重开');
    await admin.delegate(member.id, admin.project, 'validate-effort', 'accept');
  } finally {
    gate.release();
    await admin.close(info);
  }
});

test('成员模型空列表及刷新失败时仍可键盘重试', async ({ page, context }, info) => {
  const admin = await setupAdmin(context);
  try {
    const providers = [
      ['空模型列表', [admin.fixtureFile, 'misleading-model-option', admin.trace]],
      ['诊断失败', [join(admin.directory, 'missing-acp-agent.mjs')]],
    ].map(([name, args]) =>
      admin.configuration.provider.create({
        name,
        kind: 'acp',
        enabled: true,
        settings: {
          entryPath: process.execPath,
          args,
          controlTimeoutMs: 5000,
          promptTimeoutMs: 5000,
        },
      }),
    );
    const host = await admin.open(page);
    const { frame } = host;
    const provider = frame.getByRole('combobox', { name: '提供方', exact: true });
    const refresh = frame.getByRole('button', { name: '刷新模型', exact: true });
    const model = frame.getByRole('combobox', { name: '模型', exact: true });
    await frame.getByRole('button', { name: '添加成员', exact: true }).last().click();
    await provider.selectOption(providers[0].id);
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect(model.locator('option:checked')).toHaveText('提供方未列出可选模型');
    await expect(refresh).toBeEnabled();
    await expect(refresh).toBeFocused();
    await expect(model).toBeDisabled();
    await expect(model).toHaveValue('');
    await capture(host, info, '提供方未列出模型');

    await provider.selectOption(providers[1].id);
    await expect(model.locator('option:checked')).toHaveText('请刷新并选择模型');
    await refresh.focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByRole('alert')).toBeVisible();
    await expect(refresh).toBeEnabled();
    await expect(refresh).toBeFocused();
    await expect(model).toBeDisabled();
    await expect(model).toHaveValue('');
    await page.keyboard.press('Enter');
    await expect(frame.getByRole('alert')).toBeVisible();
    await expect(refresh).toBeEnabled();
    await expect(refresh).toBeFocused();
    const discoveries = host.operations.filter(
      ({ args }) => args.command.action === 'discoverOptions',
    );
    expect(discoveries).toHaveLength(3);
    await expect(frame.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await capture(host, info, '模型刷新失败后键盘重试');
  } finally {
    await admin.close(info);
  }
});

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
    const tasks = tabs.getByRole('tab', { name: '任务', exact: true });
    await expect(tasks).toBeFocused();
    await tasks.press('ArrowRight');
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

test('任务目录与成员任务翻页键盘接续焦点，宽窗预览及刷新保留焦点', async ({
  page,
  context,
}, info) => {
  const admin = await setupAdmin(context);
  try {
    const groupTitle = '键盘联合审查';
    const standalone = '独立任务';
    const titles = ['检查任务导航', '检查翻页状态', '检查焦点返回'];
    const members = titles.map((title) => admin.configuration.members.create(memberInput(title)));
    await admin.delegate(members[0].id, admin.project, 'focus-single', 'accept', {
      title: standalone,
    });
    const { connection, metadata } = await admin.model();
    const started = await connection.invoke(
      'team_start_group',
      {
        title: groupTitle,
        tasks: members.map((member, index) =>
          request(member.id, 'focus-group-' + index, { title: titles[index] }),
        ),
      },
      metadata,
    );
    const submitted = [];
    for (const { taskId } of started.structuredContent.tasks) {
      const result = await waitFor(connection, taskId, metadata, settled);
      expect(result.status).toBe('submitted');
      submitted.push(result);
    }

    await page.setViewportSize({ width: 390, height: 760 });
    const host = await admin.open(page, { theme: 'dark' });
    const { frame } = host;
    await frame.getByRole('tab', { name: '任务', exact: true }).click();
    const search = frame.getByRole('searchbox', { name: '搜索任务' });
    const filter = frame.getByRole('combobox', { name: '任务状态' });
    const directory = frame.getByRole('complementary', { name: '任务目录' });
    const group = directory.locator('.admin-directory-target').filter({ hasText: groupTitle });
    const single = directory.locator('.admin-directory-target').filter({ hasText: standalone });
    const rows = frame.locator('.admin-batch-task-row');
    const back = frame.getByRole('button', { name: '返回任务目录', exact: true });
    const taskReturn = frame.getByRole('button', { name: groupTitle, exact: true });
    const previous = frame.getByRole('button', { name: '上一项任务' });
    const next = frame.getByRole('button', { name: '下一项任务' });
    const detail = frame.getByRole('article');

    await expect(group).toBeVisible();
    await search.focus();
    await page.keyboard.press('Tab');
    await expect(filter).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(group).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(directory).toBeHidden();
    await expect(back).toBeVisible();
    await expect.soft(back).toBeFocused({ timeout: 500 });
    await capture(host, info, '窄窗打开批次后的返回目录焦点');
    await back.press('Tab');
    await expect(rows.nth(0)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[0], exact: true })).toBeVisible();
    await expect(taskReturn).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[1], exact: true })).toBeVisible();
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[2], exact: true })).toBeVisible();
    await expect(next).toBeDisabled();
    await expect.soft(previous).toBeFocused({ timeout: 500 });
    await capture(host, info, '末项任务聚焦可用的上一项');
    await previous.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[1], exact: true })).toBeVisible();
    await expect(previous).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[0], exact: true })).toBeVisible();
    await expect(previous).toBeDisabled();
    await expect.soft(next).toBeFocused({ timeout: 500 });
    await capture(host, info, '首项任务聚焦可用的下一项');

    await next.press('Enter');
    await expect(detail.getByRole('heading', { name: titles[1], exact: true })).toBeVisible();
    await expect(next).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(previous).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(taskReturn).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rows.nth(1)).toBeFocused();
    await back.press('Enter');
    await expect(group).toBeFocused();
    await capture(host, info, '返回任务目录后聚焦原批次');

    await page.setViewportSize({ width: 1100, height: 760 });
    await single.press('Enter');
    await expect(frame.getByRole('heading', { name: standalone, exact: true })).toBeVisible();
    await expect(single).toBeFocused();
    await group.press('Enter');
    await expect(frame.getByRole('heading', { name: groupTitle, exact: true })).toBeVisible();
    await expect(group).toBeFocused();
    await rows.nth(0).press('Enter');
    await expect(detail.getByRole('heading', { name: titles[0], exact: true })).toBeVisible();
    await group.press('Enter');
    await expect(detail).toBeHidden();
    await expect.soft(group).toBeFocused({ timeout: 500 });

    await search.fill(standalone);
    await expect(frame.getByRole('heading', { name: standalone, exact: true })).toBeVisible();
    await expect(search).toBeFocused();
    await search.fill('');
    await expect(group).toBeVisible();
    await filter.focus();
    await filter.selectOption('submitted');
    await expect(single).toBeHidden();
    await expect(frame.getByRole('heading', { name: groupTitle, exact: true })).toBeVisible();
    await expect(filter).toBeFocused();
    await filter.selectOption('');
    await expect(single).toBeVisible();
    await search.fill(groupTitle);
    const first = submitted[0];
    await connection.invoke(
      'team_review',
      {
        taskId: first.taskId,
        reviewToken: first.reviewToken,
        ...verdict(first.revision),
      },
      metadata,
    );
    await expect(rows.nth(0)).toContainText('验收通过');
    await expect(search).toBeFocused();
    await capture(host, info, '宽窗自动刷新后保留任务搜索焦点');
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
    const edit = frame.getByRole('button', { name: '编辑职位与简介' });
    await edit.click();
    await expect(name).toHaveValue(member.name);
    await description.fill('键盘提交后的焦点');
    await save.focus();
    await save.press('Enter');
    await expect(feedback).toContainText('已保存更改');
    await expect(feedback).toContainText('所有项目共享');
    await expect(save).toBeDisabled();
    await expect(feedback).toBeFocused();
    expect(admin.configuration.members.get(member.id).description).toBe('键盘提交后的焦点');
    await feedback.press('Shift+Tab');
    const advanced = frame.locator('summary').filter({ hasText: '高级详情' });
    await expect(advanced).toBeFocused();
    await advanced.press('Enter');
    await advanced.press('Tab');
    const id = frame.locator('.teams-admin-fields__model-details code');
    await expect(id).toBeFocused();
    expect(await id.evaluate((node) => node.ownerDocument.getSelection().toString())).toBe(
      member.modelId,
    );
    await id.press('Shift+Tab');
    await advanced.press('Space');
    await expect(id).toBeHidden();
    await advanced.press('Shift+Tab');
    await expect(frame.getByRole('combobox', { name: '推理强度', exact: true })).toBeFocused();
    await edit.click();
    await description.fill('继续修改');
    await page.waitForTimeout(4500);
    await expect(description).toBeFocused();
    await expect(description).toHaveValue('继续修改');
  } finally {
    await admin.close(info);
  }
});
