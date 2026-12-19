import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTeamMcp } from './mcp.ts';

declare const CARD_HTML: string;
declare const ADMIN_HTML: string;

const server = createTeamMcp({ cardHtml: CARD_HTML, adminHtml: ADMIN_HTML });
await server.connect(new StdioServerTransport());
