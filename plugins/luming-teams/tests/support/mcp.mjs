import { defaultProviderId } from '../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema, McpError } from '@modelcontextprotocol/sdk/types.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { createTeamConfiguration } from '../../src/bootstrap/configuration.ts';
import { createTeamMcp } from '../../src/bootstrap/mcp.ts';
import { createTeamTasks } from '../../src/bootstrap/tasks.ts';
import { memberInput } from './member.mjs';

export const cardHtml = '<!doctype html><html><body>Card integration fixture</body></html>';
export const adminHtml = '<!doctype html><html><body>Admin integration fixture</body></html>';
export const iconSrc =
  'data:image/png;base64,' +
  readFileSync(new URL('../../assets/icon64.png', import.meta.url), 'base64');

export function context(project, threadId = 'thread-1') {
  return { threadId, 'codex/sandbox-state': { sandboxCwd: pathToFileURL(project).href } };
}

export async function connectTeam(directory, options = {}) {
  const server = createTeamMcp({ directory, cardHtml, adminHtml, iconSrc });
  const elicitations = [];
  const capabilities = options.supportsElicitation === false ? {} : { elicitation: { form: {} } };
  const client = new Client(
    { name: 'luming-teams-integration', version: '1.0.0' },
    { capabilities },
  );

  if (capabilities.elicitation) {
    client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      elicitations.push(params);

      return options.confirm ? await options.confirm(params) : { action: 'decline' };
    });
  }
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  function call(name, args, metadata) {
    return client.callTool({ name, arguments: args, _meta: metadata });
  }

  async function invoke(name, args, metadata) {
    const result = await call(name, args, metadata);
    assert.ok(!result.isError, JSON.stringify(result.content));
    assert.ok(result.structuredContent, 'Expected structured MCP tool content.');

    return result;
  }

  async function close() {
    await server.drain();
    await client.close();
    await server.close();
  }

  return { client, call, invoke, close, elicitations };
}

export async function failTool(connection, name, args, metadata) {
  try {
    const result = await connection.call(name, args, metadata);
    assert.equal(result.isError, true, JSON.stringify(result));
    return result;
  } catch (error) {
    assert.ok(error instanceof McpError, error.message);
    assert.equal(error.code, -32602);
  }
}

export async function waitFor(connection, taskId, metadata, predicate) {
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    const response = await connection.invoke('team_wait', { taskId, timeoutMs: 20 }, metadata);
    const task = response.structuredContent;
    if (predicate(task)) {
      return task;
    }

    await delay(20);
  }

  assert.fail('Timed out waiting for task ' + taskId);
}

export function settled(task) {
  return task.status !== 'queued' && task.status !== 'running';
}

export async function setupTeam(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-mcp-'));
  const project = join(directory, '项目甲');
  const other = join(directory, '项目乙');
  for (const root of [project, other]) {
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'view.ts'), 'export const width = 320;\n');
  }

  const { members, provider } = createTeamConfiguration(directory);
  const settings = provider.get(defaultProviderId);
  const entryPath = fileURLToPath(new URL('../fixtures/acp-agent.mjs', import.meta.url));
  provider.update(settings.id, settings.revision, {
    settings: { ...settings.settings, entryPath, promptTimeoutMs: 5000 },
  });
  const member = members.create(memberInput());
  const connections = [];

  t.after(async () => {
    for (const root of [project, other]) {
      const tasks = createTeamTasks({ directory, project: root });
      const active = tasks.list().filter((task) => !settled(task));
      for (const task of active) {
        const latest = tasks.get(task.id);
        if (!settled(latest)) {
          tasks.cancel(task.id);
        }
      }
    }

    for (const connection of connections) {
      await connection.close();
    }

    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  });

  async function open(options) {
    const connection = await connectTeam(directory, options);
    connections.push(connection);
    return connection;
  }

  const connection = await open();
  return { directory, project, other, members, provider, member, connection, open };
}
