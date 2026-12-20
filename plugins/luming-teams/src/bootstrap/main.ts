import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTeamMcp } from './mcp.ts';

declare const CARD_HTML: string;
declare const ADMIN_HTML: string;
declare const TEAM_ICON_SRC: string;

const server = createTeamMcp({
  cardHtml: CARD_HTML,
  adminHtml: ADMIN_HTML,
  iconSrc: TEAM_ICON_SRC,
});
await server.connect(new StdioServerTransport());
