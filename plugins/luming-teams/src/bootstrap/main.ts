import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTeamMcp } from './mcp.ts';
import { createCredentials } from './credentials.ts';

declare const CARD_HTML: string;
declare const ADMIN_HTML: string;
declare const TEAM_ICON_SRC: string;
declare const RUNTIME_DIRECTORY: string;

const server = createTeamMcp({
  credentials: createCredentials(RUNTIME_DIRECTORY),
  cardHtml: CARD_HTML,
  adminHtml: ADMIN_HTML,
  iconSrc: TEAM_ICON_SRC,
});
await server.connect(new StdioServerTransport());
