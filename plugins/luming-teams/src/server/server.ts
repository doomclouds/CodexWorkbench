import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { teamsVersion } from '../contracts/version.ts';
import { createContexts, type OpenProject } from './context.ts';
import { registerMentions } from './mentions/search.ts';
import { registerAdminPage } from './resources/admin.ts';
import { registerCard } from './resources/card.ts';
import { registerTaskTools } from './tools/tasks.ts';
import { registerAdministration } from './tools/admin.ts';
import type { Administration } from './tools/manage-commands.ts';

interface TeamServerOptions {
  candidates: Parameters<typeof registerMentions>[1];
  open: OpenProject;
  cardHtml: string;
  adminHtml: string;
  iconSrc: string;
  administration: Administration;
}

export function createServer(options: TeamServerOptions) {
  const icons = [{ src: options.iconSrc, mimeType: 'image/png', sizes: ['64x64'] }];
  const server = new McpServer(
    { name: 'luming-teams', version: teamsVersion, icons },
    {
      capabilities: {
        experimental: { 'codex/sandbox-state': {} },
        extensions: { 'openai/mentions': { searchTool: 'team_mentions', searchHint: '团队成员' } },
      },
      instructions:
        '委派默认只读，只有用户明确要求修改且成员引用允许工作区写入时才能请求 workspace-write，不得自行提权。用户明确委派给已引用的职位后，单人使用 team_start。多位成员独立执行时一次调用 team_start_group 展示聚合卡片，不逐人启动。保持同一轮，按各自的任务 ID 调用 team_wait 直到每项交付或结束。独立检查交付后带当前版本和凭据调用 team_review。不得将成员回复直接当作验收通过。',
    },
  );
  const contexts = createContexts(options.open);
  registerMentions(server, options.candidates);
  registerCard(server, options.cardHtml);
  registerAdminPage(server, options.adminHtml, icons);
  registerTaskTools(server, contexts.current);
  const drainAdministration = registerAdministration(
    server,
    contexts.current,
    options.administration,
  );

  return Object.assign(server, {
    async drain() {
      await Promise.all([contexts.drain(), drainAdministration()]);
    },
  });
}
