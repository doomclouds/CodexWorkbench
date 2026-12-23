import { cardSchema } from '../../src/contracts/card.ts';
import { defaultProviderId } from '../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
import {
  liveHostEnvironment,
  prepareLiveHostConfig,
  prepareLiveVault,
  reportLiveVault,
  reportLiveVaultFailure,
  verifyLiveVault,
} from './live-vault.mjs';

const exe = process.argv[2];
assert.ok(exe, 'Pass the absolute path to the desktop Codex executable');
const liveVault = process.argv[3] === '--live-vault';
const source = resolve(import.meta.dirname, '../..');
const { manifest, entry, marketplace: catalog } = readRelease(source);
const server = manifest.name;
const marketplace = catalog.name;
const root = mkdtempSync(join(tmpdir(), 'teams-codex-'));
const env = {
  ...(liveVault ? liveHostEnvironment(root) : process.env),
  CODEX_HOME: join(root, 'codex'),
  HOME: root,
  USERPROFILE: root,
  APPDATA: join(root, 'appdata'),
  LOCALAPPDATA: join(root, 'localappdata'),
  XDG_CONFIG_HOME: join(root, 'config'),
  XDG_DATA_HOME: join(root, 'data'),
  XDG_CACHE_HOME: join(root, 'cache'),
  XDG_STATE_HOME: join(root, 'state'),
};
delete env.OPENAI_API_KEY;
delete env.DEEPSEEK_API_KEY;
delete env.LUMING_ACP_FIXTURE_PHASE_TRACE;
const market = join(root, 'market');
const marketFile = join(market, '.agents', 'plugins', 'marketplace.json');

function prepare() {
  const plugin = resolve(market, entry.source.path);
  mkdirSync(join(market, '.agents', 'plugins'), { recursive: true });
  mkdirSync(env.CODEX_HOME);
  if (liveVault) {
    prepareLiveHostConfig(env);
    reportLiveVault('isolated_environment', { inheritedCredentials: false });
  }
  copyPackage(source, plugin);
  verifyPackage(plugin, manifest);

  writeFileSync(marketFile, JSON.stringify({ ...catalog, plugins: [entry] }));
  const run = (args) =>
    execFileSync(exe, args, {
      env,
      cwd: liveVault ? root : tmpdir(),
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  console.log(run(['--version']).trim());
  run(['plugin', 'marketplace', 'add', market]);
  run(['plugin', 'add', server + '@' + marketplace]);
  const config = createTeamConfiguration(join(root, '.codexworkbench', server, 'data'));
  if (liveVault) {
    return prepareLiveVault(config);
  }

  const provider = config.provider.get(defaultProviderId);
  const fixture = join(root, 'agent.mjs');
  cpSync(join(source, 'tests', 'fixtures', 'acp-agent.mjs'), fixture);
  config.provider.update(provider.id, provider.revision, {
    settings: {
      ...provider.settings,
      entryPath: fixture,
    },
  });

  return [
    config.members.create(memberInput('审查官')),
    config.members.create(memberInput('验证官', { avatar: 'owl', sortOrder: 20 })),
  ];
}

function rpcClient(child) {
  let number = 0;
  const pending = new Map();
  const send = (value) => child.stdin.write(JSON.stringify(value) + '\n');
  const rl = createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    let response;
    try {
      response = JSON.parse(line);
    } catch (error) {
      for (const item of pending.values()) {
        item.reject(new Error('Invalid App Server response', { cause: error }));
      }
      pending.clear();
      child.kill();
      return;
    }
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

  for (const file of ['server.mjs', 'dsh-launch.mjs', 'import-credential.mjs']) {
    assert.deepEqual(
      readFileSync(join(installed, 'runtime', file)),
      readFileSync(join(source, 'runtime', file)),
    );
  }
  console.log(
    `Installed package ${manifest.version}: repository marketplace, icon assets, skill metadata and prebuilt MCP runtime verified.`,
  );
}

async function inspectThread(call, cwd, members) {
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
  for (const member of members) {
    const items = (await tool(search, { query: member.name.slice(0, 2) })).structuredContent.items;
    assert.equal(items.length, 1);
    const selected = JSON.parse((await read(items[0].uri)).text);
    assert.equal(selected.memberId, member.id);
  }
  const uri = current.tools.team_start._meta.ui.resourceUri;
  const card = await read(uri);
  assert.equal(card.mimeType, 'text/html;profile=mcp-app');
  const groupStart = current.tools.team_start_group;
  assert.deepEqual(groupStart._meta.ui.visibility, ['model']);
  assert.equal((await read(groupStart._meta.ui.resourceUri)).mimeType, 'text/html;profile=mcp-app');
  assert.deepEqual(current.tools.team_group_progress._meta.ui.visibility, ['app']);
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

async function verifyAdmin(first, second, third, members, taskId, groupTaskIds) {
  const memberIds = members.map(({ id }) => id);
  const admin = await openAdmin(first);
  const catalog = await admin.command({ action: 'catalog' });
  assert.deepEqual(
    catalog.members.map(({ id }) => id),
    memberIds,
  );
  assert.equal(catalog.providers[0].id, members[0].providerId);
  assert.equal(catalog.providers[0].service.status, 'ready');
  assert.ok(catalog.providers[0].service.lastTaskAt > 0);
  const groups = await admin.command({ action: 'groups', limit: 10 });
  assert.equal(groups.hasMore, false);
  assert.equal(groups.items.length, 2);
  const standalone = groups.items.find(({ id }) => id === taskId);
  assert.deepEqual(
    standalone.tasks.map(({ id, status }) => [id, status]),
    [[taskId, 'accepted']],
  );
  const batch = groups.items.find(({ id }) => id === groupTaskIds[0]);
  assert.equal(batch.title, '检查缩放与焦点');
  assert.deepEqual(
    batch.tasks.map(({ id, status }) => [id, status]),
    groupTaskIds.map((id) => [id, 'accepted']),
  );

  for (const id of [taskId, ...groupTaskIds]) {
    const detail = await admin.command({ action: 'detail', taskId: id });
    assert.equal(detail.id, id);
    assert.equal(detail.review.summary, '已复核');
  }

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
  assert.ok(!('projects' in readback));
  assert.deepEqual(await otherAdmin.command({ action: 'groups', limit: 10 }), groups);
  const crossProject = await openAdmin(third);
  const crossCatalog = await crossProject.command({ action: 'catalog' });
  assert.equal(crossCatalog.members.find((entry) => entry.id === updated.id)?.name, updated.name);
  assert.deepEqual(await crossProject.command({ action: 'groups', limit: 10 }), {
    items: [],
    hasMore: false,
  });

  for (const id of [taskId, ...groupTaskIds]) {
    const forbidden = await third.tool('team_admin', {
      adminToken: crossProject.adminToken,
      command: { action: 'detail', taskId: id },
    });
    assert.equal(forbidden.isError, true);
  }

  await otherAdmin.command({
    action: 'deleteMember',
    memberId: updated.id,
    expectedRevision: updated.revision,
  });
  assert.deepEqual(
    (await admin.command({ action: 'catalog' })).members.map(({ id }) => id),
    memberIds,
  );
  console.log(
    'Verified the single Thread management entrypoint, app-only operations, thread credentials and global member create/update/delete.',
  );
}

async function verifyGroup(thread, members, singleToken) {
  const title = '检查缩放与焦点';
  const requests = [
    request(members[0].id, 'host-group-layout', {
      title: '核查视口尺寸',
      instructions: '复核缩放范围与视口尺寸',
    }),
    request(members[1].id, 'host-group-focus', {
      title: '核查键盘焦点',
      instructions: '复核键盘切换顺序与焦点恢复',
    }),
  ];
  const started = await thread.tool('team_start_group', { title, tasks: requests });
  assert.ok(!started.isError, JSON.stringify(started.content));
  assert.equal(started.structuredContent.title, title);
  const tasks = started.structuredContent.tasks.map((task) => cardSchema.parse(task));
  assert.deepEqual(
    tasks.map(({ memberId, title }) => ({ memberId, title })),
    requests.map(({ memberId, title }) => ({ memberId, title })),
  );
  const taskIds = tasks.map(({ taskId }) => taskId);
  assert.equal(new Set(taskIds).size, requests.length);
  const groupToken = started._meta.groupToken;
  assert.ok(typeof groupToken === 'string' && groupToken.length > 0);
  assert.notEqual(groupToken, singleToken);
  assert.ok(!JSON.stringify(started.structuredContent).includes(groupToken));
  assert.ok(!JSON.stringify(started.content).includes(groupToken));

  async function progress(afterRevisions) {
    const response = await thread.tool('team_group_progress', { groupToken, afterRevisions });
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent.updates.map((task) => cardSchema.parse(task));
  }

  const initial = await progress([0, 0]);
  assert.deepEqual(
    initial.map(({ taskId }) => taskId),
    taskIds,
  );
  assert.deepEqual(
    initial.map(({ memberId }) => memberId),
    members.map(({ id }) => id),
  );
  initial.forEach((task, index) => assert.ok(task.revision >= tasks[index].revision));

  const deliveries = await Promise.all(
    taskIds.map((taskId) => thread.tool('team_wait', { taskId })),
  );

  for (const [index, response] of deliveries.entries()) {
    assert.ok(!response.isError, JSON.stringify(response.content));
    const delivery = response.structuredContent;
    assert.equal(delivery.taskId, taskIds[index]);
    assert.equal(delivery.memberId, requests[index].memberId);
    assert.equal(delivery.status, 'submitted');
    assert.ok(delivery.delivery.content.startsWith('fixture: '));
    assert.ok(delivery.delivery.content.includes(requests[index].instructions));
    assert.ok(!delivery.delivery.content.includes(requests[1 - index].instructions));
  }

  const submitted = await progress([0, 0]);
  assert.deepEqual(
    submitted.map(({ taskId }) => taskId),
    taskIds,
  );
  assert.ok(submitted.every(({ status }) => status === 'submitted'));
  const revisions = submitted.map(({ revision }) => revision);
  for (const [index, { structuredContent: delivery }] of deliveries.entries()) {
    const review = await thread.tool('team_review', {
      taskId: delivery.taskId,
      reviewToken: delivery.reviewToken,
      ...verdict(delivery.revision),
    });
    assert.ok(!review.isError, JSON.stringify(review.content));
    assert.equal(review.structuredContent.status, 'accepted');
    const updates = await progress(revisions);
    assert.equal(updates.length, 1);
    const [updated] = updates;
    assert.equal(updated.taskId, taskIds[index]);
    assert.equal(updated.memberId, requests[index].memberId);
    assert.equal(updated.status, 'accepted');
    assert.equal(updated.revision, review.structuredContent.revision);
    assert.ok(updated.revision > revisions[index]);
    assert.deepEqual(updated.review, { summary: '已复核', passed: 2, total: 2 });
    revisions[index] = updated.revision;
  }
  assert.deepEqual(await progress(revisions), []);
  const accepted = await progress([0, 0]);
  assert.deepEqual(
    accepted.map(({ taskId }) => taskId),
    taskIds,
  );
  assert.ok(accepted.every(({ status }) => status === 'accepted'));
  const unauthorized = await thread.tool('team_group_progress', {
    groupToken: singleToken,
    afterRevisions: [0, 0],
  });
  assert.equal(unauthorized.isError, true);
  console.log(
    'App Server verified one two-member group, independent fixture deliveries and revision-based aggregate progress.',
  );

  return { taskIds, groupToken };
}

async function verifyCommunication(leader, otherThread) {
  const { provider, members } = createTeamConfiguration(
    join(root, '.codexworkbench', server, 'data'),
  );
  const current = provider.get(defaultProviderId);
  const entryPath = join(source, 'tests', 'fixtures', 'communication-agent.mjs');
  provider.update(current.id, current.revision, { settings: { ...current.settings, entryPath } });
  const member = members.create(memberInput('通信核验员'));
  const start = await leader.tool('team_start', request(member.id, 'host-communication'));
  assert.ok(!start.isError);
  const { taskId } = start.structuredContent;
  let question;
  let afterSequence = 0;
  const deadline = Date.now() + 12000;
  while (!question && Date.now() < deadline) {
    const response = await leader.tool('team_wait', {
      targets: [{ taskId, afterSequence }],
      timeoutMs: 1500,
    });
    assert.ok(!response.isError);
    const [update] = response.structuredContent.tasks;
    assert.equal(update.status, 'running');
    question = update.messages.find((item) => item.kind === 'question');
    afterSequence = update.nextSequence;
  }
  assert.ok(question);
  const reply = {
    taskId,
    kind: 'answer',
    replyTo: question.sequence,
    requestId: randomUUID(),
    text: randomUUID(),
  };
  assert.equal((await otherThread.tool('team_send_message', reply)).isError, true);
  const sent = await leader.tool('team_send_message', reply);
  assert.equal(sent.structuredContent.message.status, 'queued');
  const end = await leader.tool('team_wait', { taskId });
  assert.equal(end.structuredContent.status, 'submitted');
  assert.ok(end.structuredContent.delivery.content.includes(reply.text));
  const card = await leader.tool('team_progress', { taskId, cardToken: start._meta.cardToken });
  const { messages, reportCount } = cardSchema.parse(card.structuredContent);
  assert.equal(reportCount, 2);
  assert.equal(
    messages.find((item) => item.sequence === sent.structuredContent.message.sequence).status,
    'acknowledged',
  );
  assert.equal(card.structuredContent.delivery, undefined);
  console.log(
    'Installed runtime verified report, question, cross-thread rejection, reply, acknowledgement and matching delivery.',
  );
}

async function verify(call, members) {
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
  const first = await inspectThread(call, cwd, members);
  if (liveVault) {
    await verifyLiveVault(first, await openAdmin(first), members, cwd);
    return;
  }
  assert.equal(first.items.length, 0);
  console.log('Member reference read. No search side effects.');
  const started = await first.tool('team_start', request(members[0].id, 'host-proof'));
  assert.ok(!started.isError, JSON.stringify(started.content));
  const { taskId } = started.structuredContent;
  const delivery = (await first.tool('team_wait', { taskId })).structuredContent;
  assert.equal(
    delivery.status,
    'submitted',
    'Fixture delivery status: ' +
      delivery.status +
      ' (' +
      (delivery.errorCode ?? 'no failure code') +
      ')',
  );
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
  const group = await verifyGroup(first, members, started._meta.cardToken);
  const restored = await first.tool('team_group_progress', {
    taskIds: group.taskIds,
    afterRevisions: [1, 1],
  });
  assert.deepEqual(
    restored.structuredContent.updates.map(({ taskId, status }) => [taskId, status]),
    group.taskIds.map((id) => [id, 'accepted']),
  );
  const second = await inspectThread(call, cwd, members);
  assert.deepEqual(
    new Set(second.items.map(({ taskId }) => taskId)),
    new Set([taskId, ...group.taskIds]),
  );
  assert.ok(second.items.every(({ status }) => status === 'accepted'));
  const third = await inspectThread(call, other, members);
  assert.equal(third.items.length, 0);
  for (const id of [taskId, ...group.taskIds]) {
    assert.ok((await third.tool('team_get', { taskId: id })).isError);
  }
  for (const thread of [second, third]) {
    const unauthorized = await thread.tool('team_group_progress', {
      groupToken: group.groupToken,
      taskIds: group.taskIds,
      afterRevisions: [0, 0],
    });
    assert.equal(unauthorized.isError, true);
  }
  console.log(
    'Verified two threads in project A, group card token isolation and isolation from project B.',
  );
  await verifyAdmin(first, second, third, members, taskId, group.taskIds);
  await verifyCommunication(first, second);
}

async function run(members) {
  const child = spawn(exe, ['app-server', '--stdio'], {
    cwd: liveVault ? root : tmpdir(),
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const exit = once(child, 'exit');
  const timer = setTimeout(
    () => {
      child.kill();
    },
    liveVault ? 240000 : 55000,
  );

  try {
    const { call, send } = rpcClient(child);
    await call('initialize', {
      clientInfo: { name: 'teams-e2e', version: '1' },
      capabilities: { experimentalApi: true },
    });
    send({ method: 'initialized' });
    await verify(call, members);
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
} catch (error) {
  if (!liveVault) {
    throw error;
  }

  reportLiveVaultFailure(error);
  process.exitCode = 1;
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(
    (error) => {
      if (!liveVault) {
        throw error;
      }

      reportLiveVault('temporary_cleanup_failed');
      process.exitCode = 1;
    },
  );
}
if (liveVault) {
  reportLiveVault('result', { status: process.exitCode ? 'failed' : 'passed' });
}
