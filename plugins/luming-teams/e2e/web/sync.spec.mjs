import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect, test as base } from '@playwright/test';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { memberInput } from '../../tests/support/member.mjs';
import { settled, waitFor } from '../../tests/support/mcp.mjs';
import { request, verdict } from '../../tests/support/task.mjs';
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

function button(frame, name) {
  return frame.getByRole('button', { name, exact: true });
}

function textField(frame, name) {
  return frame.getByRole('textbox', { name, exact: true });
}

function directoryItem(frame, name) {
  return frame.locator('.admin-directory-target').filter({ hasText: name });
}

function calls(host, action) {
  return host.operations.filter(({ args }) => args.command.action === action).length;
}

async function agentFor(admin) {
  const { connection, metadata } = await admin.model();
  connection.client.setRequestHandler(ElicitRequestSchema, async () => ({
    action: 'accept',
    content: { confirm: true },
  }));

  return async (name, args) => (await connection.invoke(name, args, metadata)).structuredContent;
}

test('Agent 增改删成员时，已打开的管理面板自动更新并保留当前编辑位置', async ({
  page,
  admin,
}, info) => {
  const first = admin.configuration.members.create(memberInput('同步核验员'));
  const host = await admin.open(page);
  const { frame } = host;
  await directoryItem(frame, first.name).click();
  await button(frame, '编辑职位与简介').click();
  const name = textField(frame, '职位名称');
  const instructions = textField(frame, '职责指令');
  await expect(name).toBeFocused();
  const agent = await agentFor(admin);
  const updated = await agent('team_member_update', {
    memberId: first.id,
    expectedRevision: first.revision,
    changes: { instructions: 'Agent 更新职责' },
  });
  await expect(instructions).toHaveValue('Agent 更新职责');
  await expect(name).toBeFocused();

  await instructions.fill('本地草稿AB');
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowLeft');
  const created = await agent('team_member_create', memberInput('新成员', { sortOrder: 20 }));
  await expect(directoryItem(frame, created.name)).toBeVisible();
  await expect(directoryItem(frame, first.name)).toHaveAttribute('aria-current', 'true');
  await expect(instructions).toBeFocused();
  await page.keyboard.press('X');
  await expect(instructions).toHaveValue('本地草稿AX');
  await expect(frame.getByRole('dialog')).toHaveCount(0);
  await capture(host, info, 'Agent 新增成员后，本地草稿仍可继续编辑');

  const remote = await agent('team_member_update', {
    memberId: first.id,
    expectedRevision: updated.revision,
    changes: { description: '远端更新简介' },
  });
  const dialog = frame.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await button(dialog, '核对更改').click();
  await expect(dialog).toContainText('远端更新简介');
  await button(dialog, '保留我的修改').click();
  await expect(instructions).toHaveValue('本地草稿AX');
  await button(frame, '保存更改').click();
  await expect
    .poll(() => admin.configuration.members.get(first.id))
    .toMatchObject({
      revision: remote.revision + 1,
      instructions: '本地草稿AX',
      description: '远端更新简介',
    });
  await agent('team_member_delete', { memberId: created.id, expectedRevision: created.revision });
  await expect(directoryItem(frame, created.name)).toHaveCount(0);
  await expect(directoryItem(frame, first.name)).toHaveAttribute('aria-current', 'true');
  expect(calls(host, 'discoverOptions')).toBe(0);
  expect(calls(host, 'testConnection')).toBe(0);
});

test('Agent 增改删提供方后自动同步目录和所选提供方表单', async ({ page, admin }, info) => {
  const host = await admin.open(page);
  const { frame } = host;
  await frame.getByRole('tab', { name: '提供方' }).click();
  const agent = await agentFor(admin);
  const created = await agent('team_provider_create', {
    name: '测试提供方',
    enabled: true,
    kind: 'acp',
    settings: {
      entryPath: process.execPath,
      args: [admin.fixtureFile],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const added = directoryItem(frame, created.name);
  await expect(added).toBeVisible();
  await added.click();
  const name = textField(frame, '名称');
  await expect(name).toHaveValue(created.name);
  const updated = await agent('team_provider_update', {
    providerId: created.id,
    expectedRevision: created.revision,
    changes: { name: 'Agent 改名提供方', enabled: false },
  });
  await expect(name).toHaveValue(updated.name);
  await expect(directoryItem(frame, updated.name)).toHaveAttribute('aria-current', 'true');
  await expect(frame.getByRole('checkbox', { name: '已启用' })).not.toBeChecked();
  await capture(host, info, 'Agent 修改提供方后目录和表单同步');
  await agent('team_provider_delete', {
    providerId: created.id,
    expectedRevision: updated.revision,
  });
  await expect(directoryItem(frame, updated.name)).toHaveCount(0);
  await expect(textField(frame, '名称')).toHaveValue(
    admin.configuration.provider.get('deepseek-harness').name,
  );
  expect(calls(host, 'discoverOptions')).toBe(0);
});

test('面板隐藏时停止读取，恢复可见立即更新，慢读取期间合并后续刷新', async ({
  page,
  admin,
}, info) => {
  const member = admin.configuration.members.create(memberInput('可见性核验员'));
  const host = await admin.open(page);
  const { frame, connection } = host;
  const instructions = textField(frame, '职责指令');
  await expect(instructions).toHaveValue(member.instructions);
  await frame.locator('html').evaluate((element) => {
    const doc = element.ownerDocument;
    Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
    doc.dispatchEvent(new Event('visibilitychange'));
  });
  const previousReads = calls(host, 'catalog');
  const agent = await agentFor(admin);
  await agent('team_member_update', {
    memberId: member.id,
    expectedRevision: member.revision,
    changes: { instructions: '恢复可见后的职责' },
  });
  await page.waitForTimeout(4500);
  expect(calls(host, 'catalog')).toBe(previousReads);
  await expect(instructions).toHaveValue(member.instructions);

  const release = Promise.withResolvers();
  const arrived = Promise.withResolvers();
  const call = connection.call;
  connection.call = async (...args) => {
    const result = await call(...args);
    if (args[1].command.action === 'catalog') {
      arrived.resolve();
      await release.promise;
    }

    return result;
  };

  try {
    await frame.locator('html').evaluate((element) => {
      const doc = element.ownerDocument;
      Reflect.deleteProperty(doc, 'hidden');
      doc.dispatchEvent(new Event('visibilitychange'));
    });
    await arrived.promise;
    await frame.locator('html').evaluate((element) => {
      const win = element.ownerDocument.defaultView;
      win.dispatchEvent(new Event('focus'));
      win.dispatchEvent(new Event('focus'));
    });
    await page.waitForTimeout(4500);
    expect(calls(host, 'catalog')).toBe(previousReads + 1);
    await expect(instructions).toHaveValue(member.instructions);
  } finally {
    release.resolve();
  }
  await expect(instructions).toHaveValue('恢复可见后的职责');
  await capture(host, info, '恢复可见后，无需重开面板即可读取新职责');
});

test('任务历史及打开的详情自动跟进派发、交付、验收，终态详情不重复读取', async ({
  page,
  admin,
}, info) => {
  const { provider, members } = admin.configuration;
  const initialProvider = provider.get('deepseek-harness');
  const gate = join(admin.directory, 'task-gate');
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
  writeFileSync(gate + '.open', '');
  provider.update(initialProvider.id, initialProvider.revision, {
    settings: { ...initialProvider.settings, entryPath, promptTimeoutMs: 15000 },
  });
  const member = members.create(memberInput('历史同步员'));
  writeFileSync(gate + '.prompt', '');
  await admin.delegate(member.id, admin.project, 'seed-history', 'accept', { title: '既有任务' });
  rmSync(gate + '.prompt');
  const host = await admin.open(page);
  const { frame } = host;
  await frame.getByRole('tab', { name: '任务', exact: true }).click();
  const filter = frame.getByRole('combobox', { name: '任务状态', exact: true });
  await filter.selectOption('running');
  await expect(frame.locator('.admin-directory-target:visible')).toHaveCount(0);
  const { connection, metadata } = await admin.model();
  const started = await connection.invoke(
    'team_start',
    request(member.id, 'auto-history', { title: '持续同步任务' }),
    metadata,
  );
  const row = directoryItem(frame, '持续同步任务');
  try {
    await expect(row).toBeVisible();
    await row.click();
    await frame.locator('.admin-batch-task-row').filter({ hasText: '持续同步任务' }).click();
    const detail = frame.getByRole('article');
    await expect(detail.locator('header')).toContainText('执行中');
    await capture(host, info, '派发后自动显示任务与执行详情');

    writeFileSync(gate + '.prompt', '');
    const submitted = await waitFor(
      connection,
      started.structuredContent.taskId,
      metadata,
      settled,
    );
    expect(submitted.status).toBe('submitted');
    await expect(detail.locator('header')).toContainText('待验收');
    await detail.getByRole('tab', { name: '成员交付', exact: true }).click();
    await expect(detail).not.toContainText('暂无交付');
    await capture(host, info, '交付后已打开的详情自动更新');

    await connection.invoke(
      'team_review',
      {
        taskId: submitted.taskId,
        reviewToken: submitted.reviewToken,
        ...verdict(submitted.revision),
      },
      metadata,
    );
    await expect(detail.locator('header')).toContainText('验收通过');
    await detail.getByRole('tab', { name: '验收记录', exact: true }).click();
    await expect(detail).toContainText('已复核');
    await capture(host, info, '验收后已打开的详情自动更新');
    const terminalReads = calls(host, 'detail');
    const historyReads = calls(host, 'groups');
    await expect.poll(() => calls(host, 'groups')).toBeGreaterThan(historyReads);
    expect(calls(host, 'detail')).toBe(terminalReads);

    await button(frame, '持续同步任务').click();
    await expect(filter).toHaveValue('running');
    await expect(frame.locator('.admin-directory-target:visible')).toHaveCount(0);
    await filter.selectOption('');
    await row.click();
    await expect(
      frame.locator('.admin-batch-task-row').filter({ hasText: '持续同步任务' }),
    ).toContainText('验收通过');
  } finally {
    writeFileSync(gate + '.prompt', '');
  }
});
