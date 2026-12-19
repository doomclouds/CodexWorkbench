import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export const adminUri = 'ui://luming-teams/team-admin.html';
const mimeType = 'text/html;profile=mcp-app';

export function registerAdminPage(server: McpServer, html: string) {
  server.registerResource(
    'team-admin',
    adminUri,
    { mimeType, description: '鹿鸣团队成员、项目会话与提供方管理' },
    () => ({
      contents: [
        {
          uri: adminUri,
          mimeType,
          text: html,
          _meta: { ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } } },
        },
      ],
    }),
  );
}
