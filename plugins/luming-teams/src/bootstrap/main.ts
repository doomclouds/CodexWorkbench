import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTeamMcp } from './mcp.ts';

declare const CARD_HTML: string;

const server = createTeamMcp({ cardHtml: CARD_HTML });
await server.connect(new StdioServerTransport());
