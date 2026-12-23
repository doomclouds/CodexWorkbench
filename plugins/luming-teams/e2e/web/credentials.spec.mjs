import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { adminInput } from '../../src/contracts/admin.ts';
import { defaultProviderId } from '../../src/contracts/configuration.ts';
import { assertFits, capture } from './support/admin.mjs';

const adminToken = '941ee52c-17e9-40a6-afa1-2af560f20641';
const untrustedId = 'd0cd04f5-0a62-4c1f-96b1-88ede6d57387';
const acpId = 'cae25238-3080-49a6-8fc3-c77486f7dc09';
const untrustedReason =
  '无法验证 DSH 入口。请使用官方 npm 安装或 macOS 官方桌面版，并检查启动路径。';

function provider(id, name, kind, entryPath = null) {
  const now = Date.now();

  return {
    id,
    name,
    kind,
    enabled: true,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    settings: { entryPath, controlTimeoutMs: 15000, promptTimeoutMs: 900000 },
    references: { members: 0, bindings: 0, tasks: 0 },
    service: { status: 'ready', checkedAt: now, refreshedAt: now, models: [] },
  };
}

async function openCredentialFixture(page) {
  const html = readFileSync(new URL('../../dist/admin/admin.html', import.meta.url), 'utf8');
  const providers = [
    provider(defaultProviderId, 'DeepSeek Harness', 'deepseek-harness'),
    provider(untrustedId, '自定义 DSH', 'deepseek-harness', '/fixture/custom-dsh'),
    provider(acpId, '通用 ACP', 'acp', '/fixture/acp'),
  ];
  let configured = false;
  let completeNative;
  const operations = [];

  function response(command, status) {
    return command.providerId === untrustedId
      ? { status, configured: false, canManage: false, reason: untrustedReason }
      : { status, configured, canManage: true };
  }

  async function commandValue(command) {
    if (command.action === 'catalog') {
      return { projectName: '浏览器模拟认证', members: [], providers };
    }
    if (command.action === 'providerCredentialStatus') {
      return response(command, 'current');
    }

    if (command.action === 'discoverOptions') {
      const now = Date.now();
      providers[0].service = {
        status: configured ? 'ready' : 'auth',
        checkedAt: now,
        refreshedAt: now,
        models: [],
      };

      return { observedAt: now, options: [] };
    }

    if (
      command.action === 'setProviderCredential' ||
      command.action === 'deleteProviderCredential'
    ) {
      expect(command.providerId).toBe(defaultProviderId);
      const result = await new Promise((resolve) => {
        completeNative = resolve;
      });

      if (result === 'failed') {
        throw new Error('fixture-local-diagnostic');
      }

      if (result === 'changed') {
        configured = command.action === 'setProviderCredential';
      }

      return response(command, result);
    }

    throw new Error('Unexpected fixture operation: ' + command.action);
  }

  await page.exposeBinding('teamsCredentialFixtureCall', async (_source, name, args) => {
    expect(name).toBe('team_admin');
    const parsed = adminInput.parse(args);
    expect(parsed.adminToken).toBe(adminToken);
    operations.push(parsed.command);
    const value = await commandValue(parsed.command);

    return { content: [], structuredContent: { value } };
  });
  await page.setContent(
    '<style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe title="鹿鸣团队"></iframe>',
  );
  await page.evaluate(
    ({ html, adminToken }) => {
      const iframe = document.querySelector('iframe');

      function send(message) {
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*');
      }

      window.teamsHost = {
        theme(value) {
          send({ method: 'ui/notifications/host-context-changed', params: { theme: value } });
        },
      };
      window.addEventListener('message', (event) => {
        if (event.source !== iframe.contentWindow) {
          return;
        }

        const message = event.data;
        switch (message.method) {
          case 'ui/initialize':
            send({
              id: message.id,
              result: {
                protocolVersion: message.params.protocolVersion,
                hostInfo: { name: 'Luming Teams Credential Fixture', version: '1' },
                hostCapabilities: { serverTools: {} },
                hostContext: { theme: 'light', displayMode: 'fullscreen' },
              },
            });
            break;
          case 'ui/notifications/initialized':
            send({
              method: 'ui/notifications/tool-result',
              params: { content: [], structuredContent: { ready: true }, _meta: { adminToken } },
            });
            break;
          case 'tools/call':
            void window
              .teamsCredentialFixtureCall(message.params.name, message.params.arguments)
              .then(
                (result) => send({ id: message.id, result }),
                (error) =>
                  send({ id: message.id, error: { code: -32603, message: String(error) } }),
              );
            break;
        }
      });
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.srcdoc = html.replace(
        '<head>',
        "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">",
      );
    },
    { html, adminToken },
  );
  const frame = page.frameLocator('iframe');
  await frame.getByRole('tab', { name: '提供方' }).click();

  return {
    page,
    frame,
    operations,
    finishNative(status) {
      expect(typeof completeNative).toBe('function');
      completeNative(status);
      completeNative = undefined;
    },
    reviseProvider() {
      providers[0].revision += 1;
    },
  };
}

function button(scope, name) {
  return scope.getByRole('button', { name, exact: true });
}

function credentialRegion(frame) {
  return frame.getByRole('region', { name: '认证', exact: true });
}

function commands(host, action) {
  return host.operations.filter((item) => item.action === action);
}

async function openProvider(frame, name) {
  await frame.locator('.admin-directory-target').getByText(name, { exact: true }).click();
  await expect(frame.getByRole('heading', { name, exact: true })).toBeVisible();
}

async function nativeAction(host, label, action, outcome) {
  const credentials = credentialRegion(host.frame);
  const previous = commands(host, action).length;
  await button(credentials, label).click();
  await expect(credentials.getByText('请在本机系统窗口完成操作。')).toBeVisible();
  await expect.poll(() => commands(host, action).length).toBe(previous + 1);
  await expect
    .poll(() => commands(host, action).at(-1))
    .toEqual({
      action,
      providerId: defaultProviderId,
      expectedRevision: 1,
    });
  host.finishNative(outcome);
}

test('DSH 系统凭据仅通过本机操作设置、更新和删除', async ({ page }, info) => {
  const host = await openCredentialFixture(page);
  await openProvider(host.frame, 'DeepSeek Harness');
  const credentials = credentialRegion(host.frame);
  await expect(credentials.getByText('认证方式 API Key')).toBeVisible();
  await expect(credentials.getByText('凭据来源 系统凭据管理器')).toBeVisible();
  await expect(credentials.getByText('未配置', { exact: true })).toBeVisible();
  await expect(button(credentials, '设置 API Key')).toBeEnabled();
  await expect(button(credentials, '删除 API Key')).toBeDisabled();
  await expect(credentials.locator('input, textarea')).toHaveCount(0);
  await expect(host.frame.locator('input[type="password"]')).toHaveCount(0);
  await capture(host, info, '01-未配置系统凭据');

  const catalogs = commands(host, 'catalog').length;
  await expect.poll(() => commands(host, 'catalog').length).toBeGreaterThan(catalogs);
  expect(commands(host, 'providerCredentialStatus')).toHaveLength(1);

  await nativeAction(host, '设置 API Key', 'setProviderCredential', 'cancelled');
  await expect(credentials.getByText('已取消，凭据未更改。')).toBeVisible();
  await expect(credentials.getByText('未配置', { exact: true })).toBeVisible();
  await nativeAction(host, '设置 API Key', 'setProviderCredential', 'changed');
  await expect(credentials.getByText('已配置', { exact: true })).toBeVisible();
  await expect(button(credentials, '更新 API Key')).toBeEnabled();
  await expect.poll(() => commands(host, 'discoverOptions').length).toBe(1);
  await nativeAction(host, '更新 API Key', 'setProviderCredential', 'changed');
  await expect(credentials.getByText('凭据已更新')).toBeVisible();
  await expect.poll(() => commands(host, 'discoverOptions').length).toBe(2);
  await capture(host, info, '02-已配置系统凭据');

  await button(credentials, '刷新认证状态').click();
  await expect.poll(() => commands(host, 'providerCredentialStatus').length).toBe(2);
  await expect(credentials.getByText('已配置', { exact: true })).toBeVisible();
  await nativeAction(host, '更新 API Key', 'setProviderCredential', 'failed');
  await expect(credentials.getByText('状态暂不可用', { exact: true })).toBeVisible();
  await expect(credentials.getByText('凭据操作未完成，请刷新认证状态后重试。')).toBeVisible();
  await expect(host.frame.getByText('fixture-local-diagnostic')).toHaveCount(0);
  await button(credentials, '刷新认证状态').click();
  await expect.poll(() => commands(host, 'providerCredentialStatus').length).toBe(3);
  await expect(credentials.getByText('已配置', { exact: true })).toBeVisible();

  await nativeAction(host, '删除 API Key', 'deleteProviderCredential', 'cancelled');
  await expect(credentials.getByText('已取消，凭据未更改。')).toBeVisible();
  await expect(credentials.getByText('已配置', { exact: true })).toBeVisible();
  await nativeAction(host, '删除 API Key', 'deleteProviderCredential', 'changed');
  await expect(credentials.getByText('凭据已删除')).toBeVisible();
  await expect(credentials.getByText('未配置', { exact: true })).toBeVisible();
  await expect.poll(() => commands(host, 'discoverOptions').length).toBe(3);
  expect(commands(host, 'setProviderCredential')).toHaveLength(4);
  expect(commands(host, 'deleteProviderCredential')).toHaveLength(2);

  await page.evaluate(() => window.teamsHost.theme('dark'));
  await expect(host.frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 390, height: 720 });
  await credentials.scrollIntoViewIfNeeded();
  await assertFits(host);
  await capture(host, info, '03-暗色窄窗删除后');
});

test('DSH 仅管理已保存启动入口，非受信入口及通用 ACP 无凭据操作', async ({ page }, info) => {
  const host = await openCredentialFixture(page);
  const { frame } = host;
  await openProvider(frame, 'DeepSeek Harness');
  const credentials = credentialRegion(frame);
  await expect(button(credentials, '设置 API Key')).toBeEnabled();
  await frame.getByText('高级配置', { exact: true }).click();
  await frame.getByRole('textbox', { name: '启动文件' }).fill('/fixture/unsaved-dsh');
  await expect(credentials.getByText('保存启动配置后重新验证入口。')).toBeVisible();
  await expect(button(credentials, '设置 API Key')).toBeDisabled();
  await expect(button(credentials, '刷新认证状态')).toBeDisabled();
  await button(frame, '取消').click();
  await expect(button(credentials, '设置 API Key')).toBeEnabled();
  const reads = commands(host, 'providerCredentialStatus').length;
  host.reviseProvider();
  await expect.poll(() => commands(host, 'providerCredentialStatus').length).toBe(reads + 1);
  await expect(button(credentials, '设置 API Key')).toBeEnabled();
  expect(commands(host, 'providerCredentialStatus').at(-1).expectedRevision).toBe(2);

  await openProvider(frame, '自定义 DSH');
  await expect(credentials.getByText(untrustedReason)).toBeVisible();
  await expect(credentials.getByText('启动入口未获授权', { exact: true })).toBeVisible();
  await expect(credentials.getByText('未配置', { exact: true })).toHaveCount(0);
  await expect(button(credentials, '刷新认证状态')).toBeEnabled();
  await expect(button(credentials, '设置 API Key')).toBeDisabled();
  await expect(button(credentials, '删除 API Key')).toBeDisabled();
  await capture(host, info, '04-非受信入口提示');
  await openProvider(frame, '通用 ACP');
  await expect(credentials).toHaveCount(0);
  await expect(button(frame, '设置 API Key')).toHaveCount(0);
  await expect(button(frame, '删除 API Key')).toHaveCount(0);

  await button(frame, '添加提供方').first().click();
  await frame.getByRole('combobox', { name: '类型' }).selectOption({ label: 'DeepSeek Harness' });
  await expect(credentials.getByText('保存提供方并验证启动入口后可设置系统凭据。')).toBeVisible();
  await expect(button(credentials, '设置 API Key')).toHaveCount(0);
  await expect(button(credentials, '删除 API Key')).toHaveCount(0);
  expect(commands(host, 'setProviderCredential')).toHaveLength(0);
  expect(commands(host, 'deleteProviderCredential')).toHaveLength(0);
});
