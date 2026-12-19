import { defaultProviderId } from '../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { createTeamConfiguration } from '../../src/bootstrap/configuration.ts';
import { copyPackage, readRelease, verifyPackage } from '../support/package.mjs';
import { memberInput } from '../../tests/support/member.mjs';
import { request, verdict } from '../../tests/support/task.mjs';

const exe = process.argv[2];
assert.ok(exe, 'Pass the absolute path to the desktop Codex executable');
const source = resolve(import.meta.dirname, '../..');
const { manifest, entry, marketplace: catalog } = readRelease(source);
const server = manifest.name;
const marketplace = catalog.name;
const root = mkdtempSync(join(tmpdir(), 'teams-codex-'));
const env = { ...process.env, CODEX_HOME: join(root, 'codex'), HOME: root, USERPROFILE: root };
delete env.OPENAI_API_KEY;
delete env.DEEPSEEK_API_KEY;
const market = join(root, 'market');
const marketFile = join(market, '.agents', 'plugins', 'marketplace.json');

function prepare() {
  const plugin = resolve(market, entry.source.path);
  mkdirSync(join(market, '.agents', 'plugins'), { recursive: true });
  mkdirSync(env.CODEX_HOME);
  copyPackage(source, plugin);
  verifyPackage(plugin, manifest);

  writeFileSync(marketFile, JSON.stringify({ ...catalog, plugins: [entry] }));
  const run = (args) =>
    execFileSync(exe, args, {
      env,
      cwd: tmpdir(),
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  console.log(run(['--version']).trim());
  run(['plugin', 'marketplace', 'add', market]);
  run(['plugin', 'add', server + '@' + marketplace]);
  const config = createTeamConfiguration(join(root, '.codexworkbench', server));
  const provider = config.provider.get(defaultProviderId);
  const fixture = join(root, 'agent.mjs');
  cpSync(join(source, 'tests', 'fixtures', 'acp-agent.mjs'), fixture);
  config.provider.update(provider.id, provider.revision, {
    settings: {
      ...provider.settings,
      entryPath: fixture,
    },
  });

  return config.members.create(memberInput('审查官'));
}

function rpcClient(child) {
  let number = 0;
  const pending = new Map();
  const send = (value) => child.stdin.write(JSON.stringify(value) + '\n');
  const rl = createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const response = JSON.parse(line);
    if (response.method) {
      return;
    }

    const item = pending.get(response.id);
    if (item) {
      pending.delete(response.id);
      if (response.error) {
        item.reject(new Error(response.error.message));
      } else {
        item.resolve(response.result);
      }
    }
  });
  child.on('exit', () => {
    for (const item of pending.values()) {
      item.reject(new Error('App Server exited'));
    }
  });

  return {
    send,
    call: (method, params) => {
      const item = Promise.withResolvers();
      const id = ++number;
      pending.set(id, item);
      send({ id, method, params });

      return item.promise;
    },
  };
}

function assertInside(parent, path) {
  const location = relative(realpathSync(parent), realpathSync(path));
  assert.ok(location.length && !location.startsWith('..') && !isAbsolute(location));
}

async function verifyInstalledPackage(call, skill) {
  const { plugin } = await call('plugin/read', {
    marketplacePath: marketFile,
    pluginName: server,
  });
  const { summary } = plugin;
  const presentation = manifest.extensions['com.openai'].interface;
  assert.equal(summary.id, server + '@' + marketplace);
  assert.equal(summary.localVersion, manifest.version);
  assert.equal(summary.installed, true);
  assert.equal(summary.enabled, true);
  assert.equal(summary.interface.displayName, presentation.displayName);
  assert.equal(summary.interface.category, entry.category);
  assert.deepEqual(plugin.mcpServers, [server]);
  for (const field of ['logo', 'composerIcon']) {
    assert.ok(isAbsolute(summary.interface[field]));
    assertInside(root, summary.interface[field]);
    assert.deepEqual(
      readFileSync(summary.interface[field]),
      readFileSync(join(source, presentation[field])),
    );
  }

  const installed = resolve(skill.path, '../../..');
  assertInside(env.CODEX_HOME, installed);
  verifyPackage(installed, manifest);
  assert.equal(
    realpathSync(skill.interface.iconSmall),
    realpathSync(join(installed, 'skills/luming-team/assets/icon64.png')),
  );
  assert.equal(
    realpathSync(skill.interface.iconLarge),
    realpathSync(join(installed, 'skills/luming-team/assets/icon.png')),
  );
  assert.deepEqual(
    readFileSync(join(installed, 'runtime/server.mjs')),
    readFileSync(join(source, 'runtime/server.mjs')),
  );
  console.log(
    `Installed package ${manifest.version}: repository marketplace, icon assets, skill metadata and prebuilt MCP runtime verified.`,
  );
}

async function inspectThread(call, cwd, member) {
  const { thread } = await call('thread/start', { cwd, ephemeral: true, sandbox: 'read-only' });
  const threadId = thread.id;
  const { data } = await call('mcpServerStatus/list', { threadId, detail: 'full' });
  const current = data.find((entry) => entry.name === server);
  assert.ok(current, 'missing installed MCP Server');
  const base = { threadId, server };
  const tool = (name, args = {}) =>
    call('mcpServer/tool/call', { ...base, tool: name, arguments: args });
  const read = async (uri) => (await call('mcpServer/resource/read', { ...base, uri })).contents[0];
  const search = current.serverCapabilities.extensions['openai/mentions'].searchTool;
  const items = (await tool(search, { query: '审查' })).structuredContent.items;
  assert.equal(items.length, 1);
  const selected = JSON.parse((await read(items[0].uri)).text);
  assert.equal(selected.memberId, member.id);
  const uri = current.tools.team_start._meta.ui.resourceUri;
  const card = await read(uri);
  assert.equal(card.mimeType, 'text/html;profile=mcp-app');
  const entrypoints = Object.entries(current.tools)
    .filter(([, spec]) => spec._meta?.['openai/ui']?.entrypoints?.length)
    .map(([name, spec]) => [name, spec._meta['openai/ui'].entrypoints]);
  assert.deepEqual(entrypoints, [['team_manage', [{ type: 'thread' }]]]);
  const manage = current.tools.team_manage;
  assert.deepEqual(manage._meta.ui.visibility, ['app']);
  assert.deepEqual(current.tools.team_admin._meta.ui.visibility, ['app']);
  assert.notEqual(manage._meta.ui.resourceUri, uri);
  assert.equal((await read(manage._meta.ui.resourceUri)).mimeType, 'text/html;profile=mcp-app');
  const list = await tool('team_list');
  assert.ok(!list.isError, JSON.stringify(list.content));

  return { tool, items: list.structuredContent.items };
}

async function openAdmin(thread) {
  const opened = await thread.tool('team_manage');
  assert.ok(!opened.isError, JSON.stringify(opened.content));
  const adminToken = opened._meta.adminToken;
  assert.ok(typeof adminToken === 'string' && adminToken.length > 0);
  assert.ok(!JSON.stringify(opened.structuredContent ?? {}).includes(adminToken));
  assert.ok(!JSON.stringify(opened.content).includes(adminToken));

  async function command(input) {
    const response = await thread.tool('team_admin', { adminToken, command: input });
    assert.ok(!response.isError, JSON.stringify(response.content));

    return response.structuredContent.value;
  }

  return { adminToken, command };
}

async function verifyAdmin(first, second, third, member) {
  const admin = await openAdmin(first);
  const catalog = await admin.command({ action: 'catalog' });
  assert.deepEqual(
    catalog.members.map(({ id }) => id),
    [member.id],
  );
  assert.equal(catalog.providers[0].id, member.providerId);

  const input = memberInput('管理测试员', { enabled: false });
  const created = await admin.command({ action: 'createMember', input });
  assert.equal(created.name, input.name);
  assert.equal(created.enabled, false);
  const updated = await admin.command({
    action: 'updateMember',
    memberId: created.id,
    expectedRevision: created.revision,
    changes: { name: '管理测试员已编辑', instructions: '仅使用临时测试项目。' },
  });
  assert.equal(updated.id, created.id);
  assert.equal(updated.revision, created.revision + 1);
  assert.equal(updated.name, '管理测试员已编辑');
  assert.equal(updated.instructions, '仅使用临时测试项目。');

  for (const thread of [second, third]) {
    const unauthorized = await thread.tool('team_admin', {
      adminToken: admin.adminToken,
      command: { action: 'catalog' },
    });
    assert.equal(unauthorized.isError, true);
  }
  const unauthorizedEdit = await second.tool('team_admin', {
    adminToken: admin.adminToken,
    command: {
      action: 'updateMember',
      memberId: updated.id,
      expectedRevision: updated.revision,
      changes: { name: '跨对话非法编辑' },
    },
  });
  assert.equal(unauthorizedEdit.isError, true);
  const otherAdmin = await openAdmin(second);
  assert.notEqual(otherAdmin.adminToken, admin.adminToken);
  const otherCatalog = await otherAdmin.command({ action: 'catalog' });
  const readback = otherCatalog.members.find((entry) => entry.id === updated.id);
  assert.equal(readback?.name, updated.name);
  assert.equal(readback.revision, updated.revision);
  assert.equal(readback.instructions, updated.instructions);
  assert.deepEqual(readback.references, { bindings: 0, tasks: 0 });
  assert.deepEqual(readback.projects, []);
  const crossProject = await openAdmin(third);
  const crossCatalog = await crossProject.command({ action: 'catalog' });
  assert.equal(crossCatalog.members.find((entry) => entry.id === updated.id)?.name, updated.name);

  await otherAdmin.command({
    action: 'deleteMember',
    memberId: updated.id,
    expectedRevision: updated.revision,
  });
  assert.deepEqual(
    (await admin.command({ action: 'catalog' })).members.map(({ id }) => id),
    [member.id],
  );
  console.log(
    'Verified the single Thread management entrypoint, app-only operations, thread credentials and global member create/update/delete.',
  );
}

async function verify(call, member) {
  const cwd = join(root, 'project-A');
  const other = join(root, 'project-B');
  mkdirSync(cwd);
  mkdirSync(other);
  const skills = (await call('skills/list', { cwds: [cwd], forceReload: true })).data[0];
  const skill = skills.skills.find((entry) => entry.pluginId === server + '@' + marketplace);
  console.log('Installed skill', skill?.name, skill?.enabled, skill?.interface?.displayName);
  assert.equal(skill?.name, 'luming-teams:luming-team');
  assert.equal(skill.enabled, true);
  await verifyInstalledPackage(call, skill);
  const first = await inspectThread(call, cwd, member);
  assert.equal(first.items.length, 0);
  console.log('Member reference read. No search side effects.');
  const started = await first.tool('team_start', request(member.id, 'host-proof'));
  assert.ok(!started.isError, JSON.stringify(started.content));
  const { taskId } = started.structuredContent;
  const delivery = (await first.tool('team_wait', { taskId })).structuredContent;
  assert.equal(delivery.status, 'submitted');
  assert.ok(delivery.delivery.content.includes('检查窄窗布局'));
  const review = await first.tool('team_review', {
    taskId,
    reviewToken: delivery.reviewToken,
    ...verdict(delivery.revision),
  });
  assert.equal(review.structuredContent.status, 'accepted');
  const progress = await first.tool('team_progress', {
    taskId,
    cardToken: started._meta.cardToken,
  });
  assert.equal(progress.structuredContent.status, 'accepted');
  console.log('App Server returned submitted, reviewed, accepted via local fixture.');
  const second = await inspectThread(call, cwd, member);
  assert.equal(second.items[0].taskId, taskId);
  const third = await inspectThread(call, other, member);
  assert.equal(third.items.length, 0);
  assert.ok((await third.tool('team_get', { taskId })).isError);
  console.log('Verified two threads in project A and isolation from project B.');
  await verifyAdmin(first, second, third, member);
}

async function run(member) {
  const child = spawn(exe, ['app-server', '--stdio'], {
    cwd: tmpdir(),
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const exit = once(child, 'exit');
  const timer = setTimeout(() => {
    child.kill();
  }, 55000);

  try {
    const { call, send } = rpcClient(child);
    await call('initialize', {
      clientInfo: { name: 'teams-e2e', version: '1' },
      capabilities: { experimentalApi: true },
    });
    send({ method: 'initialized' });
    await verify(call, member);
  } finally {
    child.stdin.end();
    const kill = setTimeout(() => {
      child.kill();
    }, 2000);
    await exit;
    clearTimeout(timer);
    clearTimeout(kill);
  }
}

try {
  await run(prepare());
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
