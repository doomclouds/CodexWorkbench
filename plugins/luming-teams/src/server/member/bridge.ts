import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  messageInputSchema,
  taskMessageSchema,
  type MemberChannel,
  type MemberExchange,
} from '../../contracts/communication.ts';
import { teamsVersion } from '../../contracts/version.ts';

interface MemberLease {
  channel: MemberChannel;
  closed: boolean;
}

interface MemberHost {
  server: Server;
  origin: Promise<string>;
  members: Map<string, MemberLease>;
}

let sharedHost: MemberHost | undefined;

const instructions = [
  '这是鹿鸣团队当前任务的专属通信工具。继续完成主代理委派的任务，遵守原有权限、范围和验收要求。',
  '遇到实质进展、关键发现、方向变化或阻塞时，调用 mcp__luming-teams__report_progress。简短说明证据、当前阶段和下一步；无需逐步汇报。',
  '遇到影响任务目标或权限、确需主代理决定的问题时，调用 mcp__luming-teams__ask_leader。等待返回的消息，必要时调用 mcp__luming-teams__check_messages。没有答复不代表批准。等待期间可以继续不依赖该决定的工作。',
  '在合适的工作节点和最终交付前，必须调用 mcp__luming-teams__check_messages，阅读主代理的新消息。收到后在下一次通信的 acknowledge 数组明确填写对应消息的 sequence；回答主代理的提问时，在 report_progress 中填写该问题的 sequence 为 replyTo。',
  '每次发送使用新的 requestId，通信失败后重试同一次发送则复用原 requestId。避免高频轮询和重复汇报。',
].join('\n');

const sequence = taskMessageSchema.shape.sequence;
const acknowledge = z.array(sequence).max(10).optional();
const waitMs = z.int().min(0).max(20000);

function isActive(lease: MemberLease) {
  return !lease.closed && !lease.channel.signal.aborted;
}

function unavailable(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

async function exchange(lease: MemberLease, input: MemberExchange) {
  if (!isActive(lease)) {
    return unavailable('当前任务的通信已结束。');
  }

  try {
    const result = await lease.channel.exchange(input);
    if (!isActive(lease)) {
      return unavailable('当前任务的通信已结束。');
    }

    const data = {
      recorded: result.recorded,
      messages: result.messages.map(({ sequence, kind, text, replyTo, stage, next }) => ({
        sequence,
        kind,
        text,
        replyTo,
        stage,
        next,
      })),
      pending: result.pending,
    };

    return {
      content: [{ type: 'text' as const, text: JSON.stringify(data) }],
      structuredContent: data,
    };
  } catch (error) {
    if (!isActive(lease) || (error instanceof Error && error.name === 'AbortError')) {
      return unavailable('当前任务的通信已结束。');
    }

    return unavailable('通信未完成。请核对消息序号和任务状态，重试同一次发送时复用原 requestId。');
  }
}

function memberServer(lease: MemberLease) {
  const server = new McpServer({ name: 'luming-teams', version: teamsVersion }, { instructions });
  const annotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  server.registerTool(
    'report_progress',
    {
      description:
        '汇报当前任务的关键进展、证据、阶段与下一步。回答主代理的一个问题时填写 replyTo 为其消息 sequence。可显式确认收到的消息。发送失败后重试同一内容请复用 requestId。',
      inputSchema: messageInputSchema.omit({ kind: true }).extend({ acknowledge }),
      annotations,
    },
    ({ requestId, text, stage, next, replyTo, acknowledge }) =>
      exchange(lease, {
        message: {
          requestId,
          kind: replyTo === undefined ? 'report' : 'answer',
          text,
          stage,
          next,
          replyTo,
        },
        acknowledge,
      }),
  );
  server.registerTool(
    'ask_leader',
    {
      description:
        '向主代理提出当前任务中需要决定的问题。发送后最多等待指定时长；没有答复时继续不依赖该决定的工作，并在适当节点检查消息。可显式确认收到的消息。重试同一问题请复用 requestId。',
      inputSchema: messageInputSchema.pick({ requestId: true, text: true }).extend({
        acknowledge,
        waitMs: waitMs.default(15000),
      }),
      annotations,
    },
    ({ requestId, text, acknowledge, waitMs }) =>
      exchange(lease, {
        message: { requestId, kind: 'question', text },
        acknowledge,
        waitMs,
      }),
  );
  server.registerTool(
    'check_messages',
    {
      description:
        '读取当前任务中主代理尚未确认的消息，可用 acknowledge 显式确认以前收到的消息。默认立即返回，也可有限等待。交付前必须检查。',
      inputSchema: z.strictObject({ acknowledge, waitMs: waitMs.default(0) }),
      annotations,
    },
    (input) => exchange(lease, input),
  );

  return server;
}

function rejectRequest(response: ServerResponse, status: number, message: string) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
}

async function serve(host: MemberHost, request: IncomingMessage, response: ServerResponse) {
  const origin = await host.origin;
  const authority = origin.slice('http://'.length);
  if (request.headers.host !== authority) {
    rejectRequest(response, 403, 'Forbidden Host');
    return;
  }

  if (request.headers.origin !== undefined && request.headers.origin !== origin) {
    rejectRequest(response, 403, 'Forbidden Origin');
    return;
  }

  if (request.url !== '/mcp') {
    rejectRequest(response, 404, 'Not Found');
    return;
  }

  const lease = host.members.get(request.headers.authorization ?? '');
  if (!lease || !isActive(lease)) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    rejectRequest(response, 401, 'Unauthorized');
    return;
  }

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    rejectRequest(response, 405, 'Method Not Allowed');
    return;
  }

  response.setHeader('Cache-Control', 'no-store');
  const server = memberServer(lease);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 65536,
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(request, response);
  } finally {
    await server.close();
  }
}

function startHost(): MemberHost {
  const server = createServer((request, response) => {
    void serve(host, request, response).catch((error: unknown) => {
      if (response.headersSent || response.destroyed) {
        response.destroy(error instanceof Error ? error : undefined);
        return;
      }

      rejectRequest(response, 500, 'Member communication unavailable');
    });
  });
  const origin = new Promise<string>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      server.unref();
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Member communication listener has no TCP address.'));
        return;
      }

      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
  const host = { server, origin, members: new Map<string, MemberLease>() };

  return host;
}

function stopHost(host: MemberHost) {
  if (!host.server.listening) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    host.server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
    host.server.closeAllConnections();
  });
}

export async function openMemberBridge(
  channel: MemberChannel,
): Promise<{ url: string; token: string; close(): Promise<void> }> {
  channel.signal.throwIfAborted();
  const host = (sharedHost ??= startHost());
  const token = randomBytes(32).toString('base64url');
  const authorization = `Bearer ${token}`;
  const lease = { channel, closed: false };
  host.members.set(authorization, lease);
  let closing: Promise<void> | undefined;

  async function close() {
    if (!lease.closed) {
      lease.closed = true;
      host.members.delete(authorization);
      if (host.members.size === 0) {
        sharedHost = undefined;
        closing = stopHost(host);
      }
    }

    await closing;
  }

  try {
    const origin = await host.origin;
    channel.signal.throwIfAborted();
    return { url: `${origin}/mcp`, token, close };
  } catch (error) {
    await close();
    throw error;
  }
}
