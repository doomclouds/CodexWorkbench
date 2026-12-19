import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, RequestId } from '@modelcontextprotocol/sdk/types.js';
import {
  emptyInput,
  memberTarget,
  memberUpdate,
  providerTarget,
  providerUpdate,
} from '../../contracts/admin.ts';
import {
  memberSchema,
  providerDraftSchema,
  type Member,
  type ProviderConfiguration,
  type ProviderInput,
} from '../../contracts/configuration.ts';
import { TeamError } from '../context.ts';
import type { Administration } from './manage-commands.ts';
import { managed } from './management-result.ts';

const model = { ui: { visibility: ['model'] } };
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const destructive = { ...write, destructiveHint: true };

function result(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function memberSummary({ id, name, revision, enabled, providerId, modelId }: Member) {
  return { id, name, revision, enabled, providerId, modelId };
}

function providerSummary({ id, name, kind, revision, enabled }: ProviderConfiguration) {
  return { id, name, kind, revision, enabled };
}

function verifyRevision(record: Member | ProviderConfiguration, expected: number) {
  if (record.revision !== expected) {
    throw new TeamError('配置版本冲突，请重新读取目录并核对变更。');
  }
}

function launcher(settings: ProviderInput['settings']) {
  return JSON.stringify([
    settings.entryPath ?? '自动定位 DeepSeek Harness',
    ...(settings.args ?? []),
  ]);
}

async function confirm(server: McpServer, relatedRequestId: RequestId, message: string) {
  if (!server.server.getClientCapabilities()?.elicitation) {
    throw new TeamError('当前宿主无法请求确认，请在鹿鸣团队面板中操作。');
  }

  const answer = await server.server.elicitInput(
    {
      mode: 'form',
      message,
      requestedSchema: {
        type: 'object',
        properties: { confirm: { type: 'boolean', title: '我已核对并确认本次操作' } },
        required: ['confirm'],
      },
    },
    { relatedRequestId },
  );

  if (answer.action !== 'accept' || answer.content?.confirm !== true) {
    throw new TeamError('未获得确认，没有修改配置。');
  }
}

function registerProviderTools(server: McpServer, { provider }: Administration) {
  server.registerTool(
    'team_provider_create',
    {
      title: '添加团队提供方',
      description:
        '用户明确要求时添加提供方。acp 使用可信只读适配器绝对路径及逐项参数，deepseek-harness 允许 entryPath 为 null。不得传密钥。保存前向用户确认程序，不启动。',
      inputSchema: providerDraftSchema,
      annotations: write,
      _meta: model,
    },
    (input, extra) =>
      managed(async () => {
        await confirm(
          server,
          extra.requestId,
          `添加提供方「${input.name}」？今后诊断和派发可在本机运行以下程序及参数，请只允许可信的只读适配器。\n${launcher(input.settings)}`,
        );

        return result(providerSummary(provider.create(input)));
      }),
  );
  server.registerTool(
    'team_provider_update',
    {
      title: '修改团队提供方',
      description:
        '按用户要求用 team_catalog 的 ID 和版本修改名称、启用状态或完整设置。启动入口或参数变化需用户确认。',
      inputSchema: providerUpdate,
      annotations: write,
      _meta: model,
    },
    ({ providerId, expectedRevision, changes }, extra) =>
      managed(async () => {
        const before = provider.get(providerId);
        verifyRevision(before, expectedRevision);
        if (changes.settings && launcher(changes.settings) !== launcher(before.settings)) {
          await confirm(
            server,
            extra.requestId,
            `更改提供方「${before.name}」的本机程序或参数？请核实新入口为可信只读适配器。\n${launcher(changes.settings)}`,
          );
        }
        return result({
          ...providerSummary(provider.update(expectedRevision, changes, providerId)),
          changed: Object.keys(changes),
        });
      }),
  );
  server.registerTool(
    'team_provider_delete',
    {
      title: '删除团队提供方',
      description: '按用户要求删除未引用的提供方配置。确认对象及版本，不删除外部文件或历史。',
      inputSchema: providerTarget,
      annotations: destructive,
      _meta: model,
    },
    ({ providerId, expectedRevision }, extra) =>
      managed(async () => {
        const current = provider.get(providerId);
        verifyRevision(current, expectedRevision);
        const refs = provider.references(providerId);
        if (refs.members || refs.bindings || refs.tasks) {
          throw new TeamError(
            `仍有 ${refs.members} 个成员、${refs.bindings} 个会话和 ${refs.tasks} 个任务引用该提供方。可以停用。`,
          );
        }

        await confirm(
          server,
          extra.requestId,
          `从所有项目删除提供方「${current.name}」（${providerId}，版本 ${expectedRevision}）的团队配置？`,
        );
        provider.remove(providerId, expectedRevision);
        return result({ id: providerId, removed: true });
      }),
  );
}

export function registerModelManagement(server: McpServer, admin: Administration) {
  const { members } = admin;
  registerProviderTools(server, admin);
  server.registerTool(
    'team_catalog',
    {
      title: '查询团队目录',
      description:
        '只读查询全局成员和提供方 ID、状态、版本和引用数。修改前先查，返回值不含启动设置和职责。',
      inputSchema: emptyInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: model,
    },
    () =>
      managed(() => {
        const catalog = members.catalog();
        return result({
          members: catalog.members.map((item) => ({
            ...memberSummary(item),
            references: item.references,
          })),
          providers: catalog.providers.map((item) => ({
            ...providerSummary(item),
            references: item.references,
          })),
        });
      }),
  );
  server.registerTool(
    'team_member_create',
    {
      title: '添加团队成员',
      description: '仅在用户要求时创建全局成员。引用已配置的提供方 ID 和原始模型 ID，不创建会话。',
      inputSchema: memberSchema,
      annotations: write,
      _meta: model,
    },
    (input) => managed(() => result(memberSummary(members.create(input)))),
  );
  server.registerTool(
    'team_member_update',
    {
      title: '修改团队成员',
      description:
        '按用户要求修改指定成员，仅提交变动字段。用 team_catalog 返回的 ID 和版本。已有任务或绑定不能换提供方。',
      inputSchema: memberUpdate,
      annotations: write,
      _meta: model,
    },
    ({ memberId, expectedRevision, changes }) =>
      managed(() =>
        result({
          ...memberSummary(members.update(memberId, expectedRevision, changes)),
          changed: Object.keys(changes),
        }),
      ),
  );
  server.registerTool(
    'team_member_delete',
    {
      title: '删除团队成员',
      description: '按用户要求删除未引用的成员，须经用户确认。已有历史请停用。',
      inputSchema: memberTarget,
      annotations: destructive,
      _meta: model,
    },
    ({ memberId, expectedRevision }, extra) =>
      managed(async () => {
        const current = members.get(memberId);
        verifyRevision(current, expectedRevision);
        const refs = members.references(memberId);
        if (refs.bindings || refs.tasks) {
          throw new TeamError(
            `已有 ${refs.bindings} 个会话和 ${refs.tasks} 个任务引用该成员。可以停用。`,
          );
        }

        await confirm(
          server,
          extra.requestId,
          `从所有项目删除成员「${current.name}」（${memberId}，版本 ${expectedRevision}）？`,
        );
        members.remove(memberId, expectedRevision);
        return result({ id: memberId, removed: true });
      }),
  );
}
