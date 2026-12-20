import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { adminInput, emptyInput } from '../../contracts/admin.ts';
import { requireThread, TeamError, type Metadata, type Project } from '../context.ts';
import { adminUri } from '../resources/admin.ts';
import { registerModelManagement } from './model-management.ts';
import { executeAdmin, type Administration } from './manage-commands.ts';
import { managed } from './management-result.ts';

export function registerAdministration(
  server: McpServer,
  current: (meta: Metadata) => Project,
  admin: Administration,
) {
  const tokens = new Map<string, string>();
  const active = new Set<Promise<unknown>>();

  function scope(meta: Metadata) {
    const threadId = requireThread(meta);
    const project = meta?.['codex/sandbox-state'] === undefined ? undefined : current(meta);

    return { key: JSON.stringify([threadId, project?.id]), project };
  }

  server.registerTool(
    'team_manage',
    {
      title: '鹿鸣团队',
      description: '管理团队成员和提供方，查看当前项目的任务。',
      inputSchema: emptyInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: {
        ui: { resourceUri: adminUri, visibility: ['app'] },
        'openai/ui': { entrypoints: [{ type: 'thread' }] },
      },
    },
    (_input, extra) =>
      managed(() => {
        const { key } = scope(extra._meta);
        const adminToken = tokens.get(key) ?? randomUUID();
        tokens.set(key, adminToken);

        return { content: [], structuredContent: { ready: true }, _meta: { adminToken } };
      }),
  );
  server.registerTool(
    'team_admin',
    {
      title: '团队管理面板操作',
      description: '仅供当前对话的团队管理面板读取或变更配置及查询项目任务。',
      inputSchema: adminInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      _meta: { ui: { visibility: ['app'] } },
    },
    ({ adminToken, command }, extra) =>
      managed(async () => {
        const { key, project } = scope(extra._meta);
        if (tokens.get(key) !== adminToken) {
          throw new TeamError('管理授权无效，请从当前对话重新打开鹿鸣团队。');
        }

        const pending = Promise.resolve(executeAdmin(admin, command, project));
        active.add(pending);
        try {
          const value = await pending;
          return { content: [], structuredContent: { value } };
        } finally {
          active.delete(pending);
        }
      }, command.action),
  );
  registerModelManagement(server, admin);
  return async () => {
    await Promise.allSettled(active);
  };
}
