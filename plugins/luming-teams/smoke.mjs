import { defaultProviderId } from './src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createTeamConfiguration } from './src/bootstrap/configuration.ts';
import { copyPackage, readRelease, verifyPackage } from './e2e/support/package.mjs';
import { memberInput } from './tests/support/member.mjs';
import { request, verdict } from './tests/support/task.mjs';

const { manifest } = readRelease(import.meta.dirname);
const root = mkdtempSync(join(tmpdir(), 'luming-teams-package-'));
const plugin = join(root, '独立插件');
const project = join(root, '项目 A');
const client = new Client({ name: 'teams-package-check', version: '1.0.0' });

try {
  mkdirSync(project);
  copyPackage(import.meta.dirname, plugin);
  const launcher = verifyPackage(plugin, manifest);
  const fixture = join(root, 'agent.mjs');
  cpSync(join(import.meta.dirname, 'tests/fixtures/acp-agent.mjs'), fixture);
  const { members, provider } = createTeamConfiguration(
    join(root, '.codexworkbench', manifest.name, 'data'),
  );
  const initial = provider.get(defaultProviderId);
  provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, entryPath: fixture },
  });
  const member = members.create(memberInput('审查官'));
  const transport = new StdioClientTransport({
    command: process.execPath,
    cwd: plugin,
    args: launcher.args.map((arg) => arg.replace('${PLUGIN_ROOT}', plugin)),
    env: { HOME: root, USERPROFILE: root },
  });
  await client.connect(transport);
  const serverInfo = client.getServerVersion();
  assert.equal(serverInfo?.name, manifest.name);
  assert.equal(serverInfo.version, manifest.version);
  const icon = readFileSync(join(plugin, 'assets/icon64.png')).toString('base64');
  const icons = [{ src: 'data:image/png;base64,' + icon, mimeType: 'image/png', sizes: ['64x64'] }];
  assert.deepEqual(serverInfo.icons, icons, 'MCP server must advertise the packaged Teams icon');
  const meta = {
    threadId: 'package',
    'codex/sandbox-state': { sandboxCwd: pathToFileURL(project).href },
  };

  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args, _meta: meta });
    assert.ok(!response.isError, JSON.stringify(response.content));

    return response;
  }

  const { tools } = await client.listTools();
  assert.equal(tools.length, 20);
  assert.ok(tools.some((tool) => tool.name === 'team_send_message'));
  const manage = tools.find((tool) => tool.name === 'team_manage');
  assert.deepEqual(manage._meta['openai/ui'].entrypoints, [{ type: 'thread' }]);
  const { resources } = await client.listResources();
  const admin = resources.find((resource) => resource.uri === manage._meta.ui.resourceUri);
  assert.deepEqual(admin?.icons, icons, 'Thread panel must advertise the packaged Teams icon');
  const panel = await client.readResource({ uri: manage._meta.ui.resourceUri });
  assert.equal(
    panel.contents[0].text,
    readFileSync(join(import.meta.dirname, 'dist/admin/admin.html'), 'utf8'),
  );
  const { adminToken } = (await call('team_manage', {}))._meta;
  const catalog = (await call('team_admin', { adminToken, command: { action: 'catalog' } }))
    .structuredContent.value;
  assert.equal(catalog.members[0].id, member.id);
  assert.equal(catalog.projectName, '项目 A');
  const search = client.getServerCapabilities().extensions['openai/mentions'].searchTool;
  const matches = (await call(search, { query: '审查' })).structuredContent.items;
  assert.equal(matches.length, 1);
  const role = await client.readResource({ uri: matches[0].uri });
  assert.equal(JSON.parse(role.contents[0].text).memberId, member.id);
  const uri = tools.find((tool) => tool.name === 'team_start')._meta.ui.resourceUri;
  const card = await client.readResource({ uri });
  assert.equal(card.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.equal(
    card.contents[0].text,
    readFileSync(join(import.meta.dirname, 'dist/card/card.html'), 'utf8'),
  );
  const started = await call('team_start', request(member.id, 'smoke'));
  const { taskId } = started.structuredContent;
  const delivery = (await call('team_wait', { taskId })).structuredContent;
  assert.equal(delivery.status, 'submitted');
  assert.ok(delivery.delivery.content.includes('检查窄窗布局'));
  const review = await call('team_review', {
    taskId,
    reviewToken: delivery.reviewToken,
    ...verdict(delivery.revision),
  });
  assert.equal(review.structuredContent.status, 'accepted');
  const progress = await call('team_progress', { taskId, cardToken: started._meta.cardToken });
  assert.equal(progress.structuredContent.status, 'accepted');
  console.log(
    `Standalone stdio package ${manifest.version}: marketplace entry, assets, skill, ${tools.length} tools, thread panel, member reference, card, submitted, reviewed, accepted.`,
  );
} finally {
  await client.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
