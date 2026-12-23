import { groupsSchema } from '../../contracts/task-groups.ts';
import { App } from '@modelcontextprotocol/ext-apps';
import {
  catalogSchema,
  credentialResultSchema,
  diagnosticsSchema,
  historyDetailSchema,
  discoverySchema,
  type AdminCommand,
} from '../../contracts/admin.ts';
import {
  memberRecordSchema,
  providerRecordSchema,
  type Member,
  type MemberDraft,
  type ProviderConfiguration,
  type ProviderDraft,
} from '../../contracts/configuration.ts';
import type { TaskCursor, TaskStatus } from '../../contracts/task.ts';
import { dshStartupTimeoutMs } from '../../contracts/dsh.ts';
import { teamsVersion } from '../../contracts/version.ts';
import { createThemeSync } from './theme.ts';

export function adminRoot(): HTMLElement {
  const node = document.getElementById('root');
  if (!node) {
    throw new Error('管理页面缺少挂载节点。');
  }

  return node;
}

function credential(app: App) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('未收到管理授权，请重新打开鹿鸣团队。')),
      15000,
    );
    function cancel() {
      clearTimeout(timer);
      reject(new Error('无法打开管理界面，请从当前对话重新打开鹿鸣团队。'));
    }

    app.addEventListener('toolcancelled', cancel);
    app.addEventListener('toolresult', (result) => {
      const token = result._meta?.adminToken;
      if (result.isError || typeof token !== 'string' || !token) {
        cancel();
        return;
      }
      clearTimeout(timer);
      resolve(token);
    });
  });
}

function diagnosticTimeout(provider: ProviderConfiguration) {
  if (provider.kind !== 'deepseek-harness') {
    return undefined;
  }

  const control = provider.settings.controlTimeoutMs;
  const preparationAndCleanup = 40000;
  const sessionRequests = 3;
  return Math.min(
    2147483647,
    preparationAndCleanup + Math.max(control, dshStartupTimeoutMs) + sessionRequests * control,
  );
}

function clientFor(app: App, adminToken: string, dispose: () => void) {
  async function call(command: AdminCommand, timeout?: number) {
    const result = await app.callServerTool(
      {
        name: 'team_admin',
        arguments: { adminToken, command },
      },
      timeout === undefined ? undefined : { timeout },
    );

    if (result.isError) {
      const error = result.content.find((item) => item.type === 'text');
      throw new Error(error?.text ?? '管理操作未完成，请检查当前对话的连接。');
    }

    return result.structuredContent?.value;
  }

  async function callCredential(
    command: Extract<
      AdminCommand,
      { action: 'providerCredentialStatus' | 'setProviderCredential' | 'deleteProviderCredential' }
    >,
  ) {
    try {
      const timeout = command.action === 'providerCredentialStatus' ? undefined : 360000;
      return credentialResultSchema.parse(await call(command, timeout));
    } catch (cause) {
      const message =
        command.action === 'providerCredentialStatus'
          ? '读取认证状态失败，请重试。'
          : '凭据操作未完成，请刷新认证状态后重试。';

      throw new Error(message, { cause });
    }
  }

  return {
    dispose,
    async catalog() {
      return catalogSchema.parse(await call({ action: 'catalog' }));
    },
    async saveMember(input: MemberDraft, current?: Member) {
      const value = current
        ? await call({
            action: 'updateMember',
            memberId: current.id,
            expectedRevision: current.revision,
            changes: input,
          })
        : await call({ action: 'createMember', input });

      return memberRecordSchema.parse(value);
    },
    async removeMember(current: Member) {
      await call({
        action: 'deleteMember',
        memberId: current.id,
        expectedRevision: current.revision,
      });
    },
    async moveMember(current: Member, direction: 'up' | 'down') {
      await call({
        action: 'moveMember',
        memberId: current.id,
        expectedRevision: current.revision,
        direction,
      });
    },
    async saveProvider(input: ProviderDraft, current?: ProviderConfiguration) {
      const { name, enabled, settings } = input;
      const value = current
        ? await call({
            action: 'updateProvider',
            providerId: current.id,
            expectedRevision: current.revision,
            changes: { name, enabled, settings },
          })
        : await call({ action: 'createProvider', input });

      return providerRecordSchema.parse(value);
    },
    async removeProvider(current: ProviderConfiguration) {
      await call({
        action: 'deleteProvider',
        providerId: current.id,
        expectedRevision: current.revision,
      });
    },
    async maintainProvider(provider: ProviderConfiguration) {
      await call(
        {
          action: 'maintainProvider',
          providerId: provider.id,
          expectedRevision: provider.revision,
        },
        diagnosticTimeout(provider),
      );
    },
    async providerCredentialStatus(providerId: string, expectedRevision: number) {
      return callCredential({ action: 'providerCredentialStatus', providerId, expectedRevision });
    },
    async setProviderCredential(providerId: string, expectedRevision: number) {
      return callCredential({ action: 'setProviderCredential', providerId, expectedRevision });
    },
    async deleteProviderCredential(providerId: string, expectedRevision: number) {
      return callCredential({ action: 'deleteProviderCredential', providerId, expectedRevision });
    },
    async testConnection(provider: ProviderConfiguration) {
      return diagnosticsSchema.parse(
        await call(
          {
            action: 'testConnection',
            providerId: provider.id,
            expectedRevision: provider.revision,
          },
          diagnosticTimeout(provider),
        ),
      );
    },
    async discoverOptions(provider: ProviderConfiguration, modelId: string | undefined) {
      return discoverySchema.parse(
        await call(
          {
            action: 'discoverOptions',
            providerId: provider.id,
            modelId,
            expectedRevision: provider.revision,
          },
          diagnosticTimeout(provider),
        ),
      );
    },
    async groups(filter: {
      groupId?: string;
      query?: string;
      status?: TaskStatus;
      after?: TaskCursor;
      limit: number;
    }) {
      return groupsSchema.parse(await call({ action: 'groups', ...filter }));
    },
    async detail(taskId: string) {
      return historyDetailSchema.parse(await call({ action: 'detail', taskId }));
    },
  };
}

export type AdminClient = ReturnType<typeof clientFor>;

export async function connectAdmin(onRefresh: () => void): Promise<AdminClient> {
  const app = new App({ name: 'Luming Teams', version: teamsVersion }, {});
  const theme = createThemeSync('admin');
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  function refresh() {
    if (!disposed && !document.hidden) {
      onRefresh();
    }
  }
  function stopPolling() {
    clearInterval(timer);
    timer = undefined;
  }
  function startPolling() {
    if (!disposed && !document.hidden && timer === undefined) {
      timer = setInterval(refresh, 4000);
    }
  }
  function visibilityChanged() {
    if (document.hidden) {
      stopPolling();
    } else {
      refresh();
      startPolling();
    }
  }
  function dispose() {
    disposed = true;
    stopPolling();
    document.removeEventListener('visibilitychange', visibilityChanged);
    window.removeEventListener('focus', refresh);
  }

  app.onteardown = () => {
    dispose();
    return {};
  };
  app.addEventListener('hostcontextchanged', theme);
  const [token] = await Promise.all([credential(app), app.connect()]);
  theme(app.getHostContext());
  if (!disposed) {
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('focus', refresh);
    startPolling();
  }

  return clientFor(app, token, dispose);
}
