import type { McpServer, ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, RequestId } from '@modelcontextprotocol/sdk/types.js';
import {
  emptyInput,
  memberTarget,
  memberUpdate,
  providerTarget,
  providerUpdate,
  type ParsedCommand,
} from '../../contracts/admin.ts';
import {
  memberSchema,
  providerDraftSchema,
  type Member,
  type ProviderConfiguration,
  type ProviderInput,
} from '../../contracts/configuration.ts';
import { TeamError } from '../context.ts';
import { executeAdmin, type Administration } from './manage-commands.ts';
import { managed, revisionConflictMessage } from './management-result.ts';

type ModelCommand = Extract<
  ParsedCommand,
  {
    action:
      | 'createMember'
      | 'updateMember'
      | 'deleteMember'
      | 'createProvider'
      | 'updateProvider'
      | 'deleteProvider';
  }
>;

interface ModelRequest {
  requestId: RequestId;
  signal: AbortSignal;
}

const model = { ui: { visibility: ['model'] } };
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

function result(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function memberSummary({ id, name, revision, enabled, providerId, modelId }: Member) {
  return { id, name, revision, enabled, providerId, modelId };
}

function providerSummary({ id, name, kind, revision, enabled }: ProviderConfiguration) {
  return { id, name, kind, revision, enabled };
}

function verifyRevision(
  record: Member | ProviderConfiguration,
  command: Extract<ModelCommand, { expectedRevision: number }>,
) {
  if (record.revision !== command.expectedRevision) {
    throw new TeamError(revisionConflictMessage(command.action));
  }
}

function launcher(settings: ProviderInput['settings']) {
  return JSON.stringify([
    settings.entryPath ?? '自动定位 DeepSeek Harness',
    ...(settings.args ?? []),
  ]);
}

function confirmationMessage({ members, provider }: Administration, command: ModelCommand) {
  switch (command.action) {
    case 'createProvider':
      return `添加提供方「${command.input.name}」？今后诊断和派发可在本机运行以下程序及参数，请只允许可信的只读适配器。\n${launcher(command.input.settings)}`;
    case 'updateProvider': {
      const { providerId, expectedRevision, changes } = command;
      if (!changes.settings) {
        return undefined;
      }

      const current = provider.get(providerId);
      verifyRevision(current, command);
      const nextLauncher = launcher(changes.settings);
      if (nextLauncher !== launcher(current.settings)) {
        return `更改提供方「${current.name}」（${providerId}，版本 ${expectedRevision}）的本机程序或参数？请核实新入口为可信只读适配器。\n${nextLauncher}`;
      }

      return undefined;
    }
    case 'deleteProvider': {
      const { providerId, expectedRevision } = command;
      const current = provider.get(providerId);
      verifyRevision(current, command);
      const refs = provider.references(providerId);
      if (refs.members || refs.bindings || refs.tasks) {
        throw new TeamError(
          `仍有 ${refs.members} 个成员、${refs.bindings} 个会话和 ${refs.tasks} 个任务引用该提供方。可以停用。`,
        );
      }

      return `从所有项目删除提供方「${current.name}」（${providerId}，版本 ${expectedRevision}）的团队配置？`;
    }
    case 'deleteMember': {
      const { memberId, expectedRevision } = command;
      const current = members.get(memberId);
      verifyRevision(current, command);
      const refs = members.references(memberId);
      if (refs.bindings || refs.tasks) {
        throw new TeamError(
          `已有 ${refs.bindings} 个会话和 ${refs.tasks} 个任务引用该成员。可以停用。`,
        );
      }

      return `从所有项目删除成员「${current.name}」（${memberId}，版本 ${expectedRevision}）？`;
    }
    case 'createMember':
    case 'updateMember':
      return undefined;
  }
}

async function confirm(server: McpServer, request: ModelRequest, message: string) {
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
    { relatedRequestId: request.requestId, signal: request.signal },
  );

  if (answer.action !== 'accept' || answer.content?.confirm !== true) {
    throw new TeamError('未获得确认，没有修改配置。');
  }
}

function executeModelCommand(admin: Administration, command: ModelCommand): CallToolResult {
  if (command.action === 'deleteMember' || command.action === 'deleteProvider') {
    executeAdmin(admin, command);
    return result({
      id: command.action === 'deleteMember' ? command.memberId : command.providerId,
      removed: true,
    });
  }

  const record = executeAdmin(admin, command);
  const summary = 'kind' in record ? providerSummary(record) : memberSummary(record);

  return result({
    ...summary,
    ...('changes' in command ? { changed: Object.keys(command.changes) } : {}),
  });
}

type MutationSchema =
  | typeof memberSchema
  | typeof memberUpdate
  | typeof memberTarget
  | typeof providerDraftSchema
  | typeof providerUpdate
  | typeof providerTarget;

interface MutationSpec<Schema extends MutationSchema> {
  title: string;
  description: string;
  inputSchema: Schema;
  destructive?: boolean;
}

export function registerModelManagement(server: McpServer, admin: Administration) {
  function run(command: ModelCommand, request: ModelRequest) {
    return managed(async () => {
      request.signal.throwIfAborted();
      const message = confirmationMessage(admin, command);
      if (message) {
        await confirm(server, request, message);
      }

      request.signal.throwIfAborted();
      return executeModelCommand(admin, command);
    }, command.action);
  }

  function writeTool<Schema extends MutationSchema>(
    name: string,
    { destructive = false, ...spec }: MutationSpec<Schema>,
    handler: ToolCallback<Schema>,
  ) {
    server.registerTool(
      name,
      { ...spec, annotations: { ...write, destructiveHint: destructive }, _meta: model },
      handler,
    );
  }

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
        const catalog = admin.members.catalog();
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
  writeTool(
    'team_provider_create',
    {
      title: '添加团队提供方',
      description:
        '用户明确要求时添加提供方。acp 使用可信只读适配器绝对路径及逐项参数，deepseek-harness 允许 entryPath 为 null。不得传密钥。保存前向用户确认程序，不启动。',
      inputSchema: providerDraftSchema,
    },
    (input, extra) => run({ action: 'createProvider', input }, extra),
  );
  writeTool(
    'team_provider_update',
    {
      title: '修改团队提供方',
      description:
        '按用户要求用 team_catalog 的 ID 和版本修改名称、启用状态或完整设置。启动入口或参数变化需用户确认。',
      inputSchema: providerUpdate,
    },
    (input, extra) => run({ action: 'updateProvider', ...input }, extra),
  );
  writeTool(
    'team_provider_delete',
    {
      title: '删除团队提供方',
      description: '按用户要求删除未引用的提供方配置。确认对象及版本，不删除外部文件或历史。',
      inputSchema: providerTarget,
      destructive: true,
    },
    (input, extra) => run({ action: 'deleteProvider', ...input }, extra),
  );
  writeTool(
    'team_member_create',
    {
      title: '添加团队成员',
      description: '仅在用户要求时创建全局成员。引用已配置的提供方 ID 和原始模型 ID，不创建会话。',
      inputSchema: memberSchema,
    },
    (input, extra) => run({ action: 'createMember', input }, extra),
  );
  writeTool(
    'team_member_update',
    {
      title: '修改团队成员',
      description:
        '按用户要求修改指定成员，仅提交变动字段。用 team_catalog 返回的 ID 和版本。已有任务或绑定不能换提供方。',
      inputSchema: memberUpdate,
    },
    (input, extra) => run({ action: 'updateMember', ...input }, extra),
  );
  writeTool(
    'team_member_delete',
    {
      title: '删除团队成员',
      description: '按用户要求删除未引用的成员，须经用户确认。已有历史请停用。',
      inputSchema: memberTarget,
      destructive: true,
    },
    (input, extra) => run({ action: 'deleteMember', ...input }, extra),
  );
}
