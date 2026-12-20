import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Icon } from '@modelcontextprotocol/sdk/types.js';

import { teamsVersion } from '../../contracts/version.ts';

export const adminUri = `ui://luming-teams/admin-${teamsVersion}.html`;
const mimeType = 'text/html;profile=mcp-app';

export function registerAdminPage(server: McpServer, html: string, icons: Icon[]) {
  server.registerResource(
    'team-admin',
    adminUri,
    { mimeType, description: '鹿鸣团队成员、项目会话与提供方管理', icons },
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
