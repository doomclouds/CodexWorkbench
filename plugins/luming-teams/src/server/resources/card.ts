import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export const cardUri = 'ui://luming-teams/task-card.html';
const mimeType = 'text/html;profile=mcp-app';

export function registerCard(server: McpServer, html: string) {
  server.registerResource(
    'team-task-card',
    cardUri,
    { mimeType, description: '鹿鸣团队任务进度和验收状态' },
    () => ({
      contents: [
        {
          uri: cardUri,
          mimeType,
          text: html,
          _meta: { ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } } },
        },
      ],
    }),
  );
}
