import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  adminHtml,
  cardHtml,
  context,
  iconSrc,
  settled,
  setupTeam,
  waitFor,
} from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

async function connectProcess(directory) {
  const client = new Client({ name: 'teams-admin-sync-test', version: '1' });
  const entry = new URL('../../../src/bootstrap/mcp.ts', import.meta.url).href;
  const script = `import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTeamMcp } from ${JSON.stringify(entry)};
const server = createTeamMcp(${JSON.stringify({ directory, cardHtml, adminHtml, iconSrc })});
await server.connect(new StdioServerTransport());`;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--input-type=module', '--eval', script],
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    stderr: 'pipe',
  });
  await client.connect(transport);

  async function invoke(name, args, metadata) {
    const result = await client.callTool({ name, arguments: args, _meta: metadata });
    assert.ok(!result.isError, JSON.stringify(result.content));

    return result;
  }

  return { invoke, close: () => client.close(), pid: transport.pid };
}

test('the same open admin token observes another stdio process changing a member and progressing its task', async (t) => {
  const { directory, project, member } = await setupTeam(t);
  const panel = await connectProcess(directory);
  t.after(() => panel.close());
  const agent = await connectProcess(directory);
  t.after(() => agent.close());
  assert.ok(panel.pid);
  assert.ok(agent.pid);
  assert.notEqual(panel.pid, agent.pid);
  const panelContext = context(project, 'admin');
  const agentContext = context(project, 'astra');
  const opening = await panel.invoke('team_manage', {}, panelContext);
  const { adminToken } = opening._meta;
  async function read(command) {
    const result = await panel.invoke('team_admin', { adminToken, command }, panelContext);

    return result.structuredContent.value;
  }

  const before = await read({ action: 'catalog' });
  assert.equal(before.members[0].instructions, member.instructions);
  await agent.invoke(
    'team_member_update',
    {
      memberId: member.id,
      expectedRevision: member.revision,
      changes: { instructions: '独立进程更新职责' },
    },
    agentContext,
  );
  const after = await read({ action: 'catalog' });
  assert.equal(after.members[0].revision, member.revision + 1);
  assert.equal(after.members[0].instructions, '独立进程更新职责');

  const started = await agent.invoke(
    'team_start',
    request(member.id, 'process-sync'),
    agentContext,
  );
  const id = started.structuredContent.taskId;
  const submitted = await waitFor(agent, id, agentContext, settled);
  assert.equal(submitted.status, 'submitted');
  const catalog = await read({ action: 'catalog' });
  assert.deepEqual(catalog.members[0].references, { bindings: 1, tasks: 1 });
  const groups = await read({ action: 'groups', limit: 20 });
  assert.equal(groups.items[0].id, id);
  assert.equal(groups.items[0].tasks[0].status, 'submitted');
  const detail = await read({ action: 'detail', taskId: id });
  assert.ok(detail.delivery.content.includes('检查窄窗布局'));
  assert.equal(detail.review, null);

  await agent.invoke(
    'team_review',
    { taskId: id, reviewToken: submitted.reviewToken, ...verdict(submitted.revision) },
    agentContext,
  );
  const reviewed = await read({ action: 'detail', taskId: id });
  assert.equal(reviewed.status, 'accepted');
  assert.equal(reviewed.review.summary, '已复核');
  assert.ok(reviewed.revision > detail.revision);
  assert.equal((await read({ action: 'groups', limit: 20 })).items[0].tasks[0].status, 'accepted');
});
