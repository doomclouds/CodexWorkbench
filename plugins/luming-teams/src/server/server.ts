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
