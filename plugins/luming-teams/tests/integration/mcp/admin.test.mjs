import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import { registerModelManagement } from '../../../src/server/tools/model-management.ts';
import { memberInput } from '../../support/member.mjs';
import { context, failTool, settled, setupTeam, waitFor } from '../../support/mcp.mjs';
import { request, verdict } from '../../support/task.mjs';

async function manage(connection, metadata) {
  const result = await connection.invoke('team_manage', {}, metadata);
  const adminToken = result._meta.adminToken;
  assert.equal(typeof adminToken, 'string');
  assert.ok(adminToken.length > 0);
  assert.deepEqual(result.structuredContent, { ready: true });

  function args(command) {
    return { adminToken, command };
  }

  return {
    adminToken,
    async call(command) {
      const response = await connection.invoke('team_admin', args(command), metadata);
      return response.structuredContent.value;
    },
    fail: (command) => failTool(connection, 'team_admin', args(command), metadata),
  };
}

function offlineProvider(directory) {
  const launcher = join(directory, 'never-start.mjs');
  const marker = join(directory, 'launcher-started');
  writeFileSync(
    launcher,
    `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(marker)}, 'started');
`,
  );

  return {
    marker,
    launcher,
    input: {
      name: 'Codex ACP',
      kind: 'acp',
      enabled: true,
      settings: {
        entryPath: process.execPath,
        args: [launcher],
        controlTimeoutMs: 5000,
        promptTimeoutMs: 5000,
      },
    },
  };
}

function updateMember(member, changes) {
  return { memberId: member.id, expectedRevision: member.revision, changes };
}

function updateProvider(provider, changes) {
  return { providerId: provider.id, expectedRevision: provider.revision, changes };
}

function deleteMember(member) {
  return { memberId: member.id, expectedRevision: member.revision };
}

function deleteProvider(provider) {
  return { providerId: provider.id, expectedRevision: provider.revision };
}

function assertPrivateFieldsAbsent(result, keys) {
  const serialized = JSON.stringify(result);
  for (const key of keys) {
    assert.ok(!serialized.includes(JSON.stringify(key) + ':'), 'Exposed ' + key);
  }
}

function assertModelSummary(result) {
  assertPrivateFieldsAbsent(result, [
    'entryPath',
    'args',
    'settings',
    'credentials',
    'instructions',
    'projects',
    'history',
    'sessionId',
  ]);
}

async function readTask(connection, member, metadata, requestId, instructions) {
  const started = await connection.invoke(
    'team_start',
    request(member.id, requestId, { instructions }),
    metadata,
  );
  const submitted = await waitFor(connection, started.structuredContent.taskId, metadata, settled);
  assert.equal(submitted.status, 'submitted');
  assert.ok(submitted.delivery.content.includes(instructions));

  return { ...submitted, cardToken: started._meta.cardToken };
}

test('admin grants stay on the issuing Thread, project and connection', async (t) => {
  const { connection, member, members, project, other, open } = await setupTeam(t);
  const metadata = context(project);
  const panel = await manage(connection, metadata);
  const catalog = await panel.call({ action: 'catalog' });
  assert.equal(catalog.members[0].id, member.id);
  assert.equal(catalog.projectName, '项目甲');

  const command = {
    action: 'updateMember',
    ...updateMember(member, { name: 'unauthorized rename' }),
  };
  await failTool(connection, 'team_admin', { command }, metadata);
  await failTool(connection, 'team_admin', { adminToken: 'invalid', command }, metadata);
  const granted = { adminToken: panel.adminToken, command };
  await failTool(connection, 'team_admin', granted, context(other));
  await failTool(connection, 'team_admin', granted, context(project, 'thread-2'));
  await failTool(connection, 'team_admin', granted, {});
  const second = await open();
  await failTool(second, 'team_admin', granted, metadata);
  await panel.fail({ action: 'catalog', project: other });
  await panel.fail({ action: 'catalog', includeService: true });
  await panel.fail({ action: 'history', memberId: member.id, limit: 1 });
  assert.deepEqual(members.get(member.id), member);

  const next = await manage(second, context(other));
  assert.notEqual(next.adminToken, panel.adminToken);
  const foreignCatalog = await next.call({ action: 'catalog' });
  assert.equal(foreignCatalog.members[0].id, member.id);
  assert.equal(foreignCatalog.projectName, '项目乙');
  await failTool(connection, 'team_manage', {}, {});

  const unscopedMetadata = { threadId: 'thread-without-project' };
  const unscoped = await manage(connection, unscopedMetadata);
  const globalCatalog = await unscoped.call({ action: 'catalog' });
  assert.equal(globalCatalog.projectName, null);
  assert.equal(globalCatalog.members[0].id, member.id);
  await unscoped.fail({ action: 'groups', limit: 1 });
  await unscoped.fail({ action: 'detail', taskId: 'unknown-task' });
  await failTool(
    connection,
    'team_admin',
    { adminToken: unscoped.adminToken, command: { action: 'catalog' } },
    context(project, unscopedMetadata.threadId),
  );
  const renamed = await unscoped.call({
    action: 'updateMember',
    ...updateMember(member, { name: 'global rename' }),
  });
  assert.equal(renamed.name, 'global rename');
  assert.equal(members.get(member.id).name, renamed.name);
  assert.equal(members.bindings(member.id).length, 0);
});

test('management displays remembered model names from explicit discovery across connections', async (t) => {
  const { connection, member, members, provider, project, other, open } = await setupTeam(t);
  const configuration = provider.get(defaultProviderId);
  const secondProvider = provider.create({
    kind: configuration.kind,
    name: 'Separate provider',
    enabled: true,
    settings: configuration.settings,
  });
  const unrelated = members.create(memberInput('Other role', { providerId: secondProvider.id }));
  const panel = await manage(connection, context(project));
  const before = await panel.call({ action: 'catalog' });
  assert.equal(before.members.find((item) => item.id === member.id).modelName, undefined);
  const { options, observedAt } = await panel.call({
    action: 'discoverOptions',
    providerId: configuration.id,
    expectedRevision: configuration.revision,
  });
  assert.deepEqual(options.find((item) => item.id === 'model').choices, [
    { value: 'model-small', name: 'Small' },
    { value: 'model-large', name: 'Large' },
  ]);
  const saved = await panel.call({
    action: 'updateMember',
    ...updateMember(member, { modelId: 'model-large' }),
  });
  const reloaded = await manage(await open(), context(other));
  const next = await reloaded.call({ action: 'catalog' });
  const managed = next.members.find((item) => item.id === member.id);
  const service = next.providers.find((item) => item.id === configuration.id).service;
  assert.equal(service.status, 'ready');
  assert.equal(observedAt, service.refreshedAt);
  assert.deepEqual(
    service.models.map(({ id, name }) => ({ id, name })),
    [
      { id: 'model-small', name: 'Small' },
      { id: 'model-large', name: 'Large' },
    ],
  );
  assert.equal(managed.modelId, 'model-large');
  assert.equal(managed.modelName, 'Large');
  assert.equal(managed.revision, saved.revision);
  assert.equal(next.members.find((item) => item.id === unrelated.id).modelName, undefined);
  assert.equal(members.get(member.id).modelName, undefined);

  const changed = provider.update(configuration.id, configuration.revision, { name: 'Changed' });
  const after = await reloaded.call({ action: 'catalog' });
  assert.equal(after.members.find((item) => item.id === member.id).modelName, undefined);
  await reloaded.call({
    action: 'discoverOptions',
    providerId: changed.id,
    expectedRevision: changed.revision,
  });
  const global = await manage(connection, { threadId: 'unscoped-catalog' });
  const globalCatalog = await global.call({ action: 'catalog' });
  assert.equal(globalCatalog.members.find((item) => item.id === member.id).modelName, 'Large');
  const modelCatalog = (await connection.invoke('team_catalog', {})).structuredContent;
  assertPrivateFieldsAbsent(modelCatalog, ['modelName', 'service']);
});

test('management uses only a matching actual execution name from the authorized project', async (t) => {
  const { connection, member, members, provider, project, other, open } = await setupTeam(t);
  const metadata = context(project);
  const submitted = await readTask(
    connection,
    member,
    metadata,
    'history-name',
    'Private objective',
  );
  assert.equal(submitted.modelName, 'Small');
  const unrelated = members.create(memberInput('Role without history'));
  const panel = await manage(connection, metadata);
  const catalog = await panel.call({ action: 'catalog' });
  assert.equal(catalog.members.find((item) => item.id === member.id).modelName, 'Small');
  assert.equal(catalog.members.find((item) => item.id === unrelated.id).modelName, undefined);
  assert.ok(!JSON.stringify(catalog).includes('Private objective'));
  const foreign = await manage(await open(), context(other));
  const foreignCatalog = await foreign.call({ action: 'catalog' });
  assert.equal(foreignCatalog.members.find(({ id }) => id === member.id).modelName, undefined);
  const global = await manage(connection, { threadId: 'unscoped-history' });
  const globalCatalog = await global.call({ action: 'catalog' });
  assert.equal(globalCatalog.members.find(({ id }) => id === member.id).modelName, undefined);

  const changed = members.update(member.id, member.revision, { modelId: 'model-large' });
  const differentModel = await panel.call({ action: 'catalog' });
  assert.equal(differentModel.members.find(({ id }) => id === member.id).modelName, undefined);
  members.update(changed.id, changed.revision, { modelId: member.modelId });
  const configuration = provider.get(defaultProviderId);
  provider.update(configuration.id, configuration.revision, { name: 'Renamed provider' });
  const differentRevision = await panel.call({ action: 'catalog' });
  assert.equal(differentRevision.members.find(({ id }) => id === member.id).modelName, undefined);
});

test('direct Thread management saves shared configuration with revisions and reference protection while offline', async (t) => {
  const { connection, member, members, provider, directory, project, open } = await setupTeam(t);
  const offline = offlineProvider(directory);
  const initial = provider.get(defaultProviderId);
  provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, entryPath: offline.launcher },
  });
  const panel = await manage(connection, context(project));
  const createdProvider = await panel.call({ action: 'createProvider', input: offline.input });
  assert.notEqual(createdProvider.id, initial.id);
  assert.equal(createdProvider.kind, 'acp');
  assert.equal(createdProvider.revision, 1);
  const changedProvider = await panel.call({
    action: 'updateProvider',
    ...updateProvider(createdProvider, { name: 'Codex local ACP' }),
  });
  assert.equal(changedProvider.revision, 2);
  assert.equal(changedProvider.id, createdProvider.id);
  const providerConflict = await panel.fail({
    action: 'updateProvider',
    ...updateProvider(createdProvider, { enabled: false }),
  });
  assert.equal(providerConflict.content[0].text, '配置版本冲突，请重新读取最新版本并核对草稿。');

  const input = memberInput('代码审查员', { providerId: changedProvider.id, sortOrder: 20 });
  const createdMember = await panel.call({ action: 'createMember', input });
  assert.notEqual(createdMember.id, member.id);
  assert.equal(createdMember.revision, 1);
  const changedMember = await panel.call({
    action: 'updateMember',
    ...updateMember(createdMember, { name: '审查官' }),
  });
  assert.equal(changedMember.id, createdMember.id);
  assert.equal(changedMember.revision, 2);
  const memberConflict = await panel.fail({
    action: 'updateMember',
    ...updateMember(createdMember, { instructions: 'stale draft' }),
  });
  assert.equal(memberConflict.content[0].text, '配置版本冲突，请重新读取最新版本并核对草稿。');
  await panel.call({ action: 'moveMember', ...deleteMember(changedMember), direction: 'up' });

  const second = await open();
  const reloaded = await manage(second, context(project, 'thread-2'));
  const catalog = await reloaded.call({ action: 'catalog' });
  assert.deepEqual(
    catalog.members.map((item) => item.id),
    [changedMember.id, member.id],
  );
  assert.equal(catalog.members[0].name, '审查官');
  assert.equal(catalog.members[0].instructions, input.instructions);
  assert.equal(
    catalog.providers.find((item) => item.id === changedProvider.id).references.members,
    1,
  );
  const referencedProvider = await reloaded.fail({
    action: 'deleteProvider',
    ...deleteProvider(changedProvider),
  });
  assert.equal(referencedProvider.content[0].text, '此提供方仍有关联成员，请先处理成员引用。');

  const disabled = await reloaded.call({
    action: 'updateMember',
    ...updateMember(catalog.members[0], { enabled: false }),
  });
  const mentions = (await connection.invoke('team_mentions', { query: '审查官' }))
    .structuredContent;
  assert.deepEqual(mentions.items, []);
  assert.equal(await panel.call({ action: 'deleteMember', ...deleteMember(disabled) }), null);
  assert.equal(
    await reloaded.call({ action: 'deleteProvider', ...deleteProvider(changedProvider) }),
    null,
  );
  assert.deepEqual(
    members.list().map((item) => item.id),
    [member.id],
  );
  assert.deepEqual(
    provider.list().map((item) => item.id),
    [initial.id],
  );
  assert.deepEqual(members.bindings(member.id), []);
  assert.deepEqual(createTeamTasks({ directory, project }).list(), []);
  assert.equal(existsSync(offline.marker), false);
  assert.equal(connection.elicitations.length + second.elicitations.length, 0);
});

test('Thread deletion with a stale revision explains that the member or provider must be confirmed again', async (t) => {
  const { connection, member, directory, project, open } = await setupTeam(t);
  const panel = await manage(connection, context(project));
  const other = await manage(await open(), context(project, 'thread-2'));
  const originalProvider = await panel.call({
    action: 'createProvider',
    input: offlineProvider(directory).input,
  });
  const changedMember = await other.call({
    action: 'updateMember',
    ...updateMember(member, { name: '另一对话的成员名称' }),
  });
  const changedProvider = await other.call({
    action: 'updateProvider',
    ...updateProvider(originalProvider, { name: '另一对话的提供方名称' }),
  });

  const memberConflict = await panel.fail({ action: 'deleteMember', ...deleteMember(member) });
  const providerConflict = await panel.fail({
    action: 'deleteProvider',
    ...deleteProvider(originalProvider),
  });
  assert.equal(
    memberConflict.content[0].text,
    '成员未删除。目标配置已变更，请核对最新信息后重新确认删除。',
  );
  assert.equal(
    providerConflict.content[0].text,
    '提供方未删除。目标配置已变更，请核对最新信息后重新确认删除。',
  );

  const staleMember = await failTool(
    connection,
    'team_member_delete',
    deleteMember(member),
    context(project),
  );
  const staleProvider = await failTool(
    connection,
    'team_provider_delete',
    deleteProvider(originalProvider),
    context(project),
  );
  assert.equal(connection.elicitations.length, 0);
  assert.equal(staleMember.content[0].text, memberConflict.content[0].text);
  assert.equal(staleProvider.content[0].text, providerConflict.content[0].text);

  const current = await panel.call({ action: 'catalog' });
  const latestMember = current.members.find((item) => item.id === member.id);
  const latestProvider = current.providers.find((item) => item.id === originalProvider.id);
  assert.equal(latestMember.name, changedMember.name);
  assert.equal(latestMember.revision, changedMember.revision);
  assert.equal(latestProvider.name, changedProvider.name);
  assert.equal(latestProvider.revision, changedProvider.revision);
  assert.equal(await panel.call({ action: 'deleteMember', ...deleteMember(latestMember) }), null);
  assert.equal(
    await panel.call({ action: 'deleteProvider', ...deleteProvider(latestProvider) }),
    null,
  );
});

test('provider name and status updates check revisions in the transaction without a separate read', async (t) => {
  const { provider, directory } = await setupTeam(t);
  const original = provider.create(offlineProvider(directory).input);
  const get = t.mock.method(provider, 'get');
  const tools = new Map();
  registerModelManagement(
    {
      registerTool(name, spec, handler) {
        tools.set(name, handler);
      },
    },
    { provider },
  );
  const update = tools.get('team_provider_update');
  const request = { signal: new AbortController().signal };
  const renamed = await update(updateProvider(original, { name: 'Renamed ACP' }), request);
  assert.equal(renamed.structuredContent.name, 'Renamed ACP');
  const stale = await update(updateProvider(original, { enabled: false }), request);
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /配置版本冲突/u);
  const disabled = await update(
    updateProvider(renamed.structuredContent, { enabled: false }),
    request,
  );
  assert.equal(disabled.structuredContent.enabled, false);
  assert.equal(disabled.structuredContent.revision, original.revision + 2);
  assert.equal(get.mock.callCount(), 0);

  const settings = { ...original.settings, promptTimeoutMs: 6000 };
  const adjusted = await update(updateProvider(disabled.structuredContent, { settings }), request);
  assert.equal(adjusted.structuredContent.revision, original.revision + 3);
  assert.equal(get.mock.callCount(), 1);
});

test('Astra writes use redacted catalog summaries and host confirmation for launchers and deletion', async (t) => {
  const { connection, open, members, provider, project, directory } = await setupTeam(t);
  const metadata = context(project);
  const offline = offlineProvider(directory);
  await failTool(connection, 'team_provider_create', offline.input, metadata);
  assert.equal(connection.elicitations.length, 1);
  assert.equal(connection.elicitations[0].mode, 'form');
  assert.equal(connection.elicitations[0].requestedSchema.properties.confirm.type, 'boolean');
  assert.ok(connection.elicitations[0].message.includes(offline.input.name));
  assert.ok(connection.elicitations[0].message.includes(JSON.stringify(offline.launcher)));
  const unsupported = await open({ supportsElicitation: false });
  await failTool(unsupported, 'team_provider_create', offline.input, metadata);
  assert.equal(provider.list().length, 1);

  const accepted = await open({
    confirm: () => ({ action: 'accept', content: { confirm: true } }),
  });
  const created = (await accepted.invoke('team_provider_create', offline.input, metadata))
    .structuredContent;
  assert.equal(accepted.elicitations.length, 1);
  assertModelSummary(created);
  assert.equal(created.name, offline.input.name);
  assert.equal(created.revision, 1);
  const changed = (
    await accepted.invoke(
      'team_provider_update',
      updateProvider(created, { name: 'Renamed ACP' }),
      metadata,
    )
  ).structuredContent;
  assert.equal(accepted.elicitations.length, 1);
  assertModelSummary(changed);
  assert.equal(changed.revision, 2);
  assert.equal(changed.id, created.id);

  const launcherChanges = updateProvider(changed, {
    settings: { ...offline.input.settings, args: [offline.launcher, 'updated'] },
  });
  await failTool(connection, 'team_provider_update', launcherChanges, metadata);
  assert.equal(connection.elicitations.length, 2);
  assert.equal(provider.get(created.id).revision, changed.revision);
  const reconfigured = (await accepted.invoke('team_provider_update', launcherChanges, metadata))
    .structuredContent;
  assert.equal(accepted.elicitations.length, 2);
  assert.equal(reconfigured.revision, 3);
  assertModelSummary(reconfigured);

  const input = memberInput('Astra managed position', { providerId: created.id });
  const createdMember = (await accepted.invoke('team_member_create', input, metadata))
    .structuredContent;
  const changedMember = (
    await accepted.invoke(
      'team_member_update',
      updateMember(createdMember, { enabled: false }),
      metadata,
    )
  ).structuredContent;
  assert.equal(changedMember.id, createdMember.id);
  assert.equal(changedMember.revision, 2);
  assertModelSummary(createdMember);
  assertModelSummary(changedMember);
  await failTool(
    accepted,
    'team_member_update',
    updateMember(createdMember, { enabled: true }),
    metadata,
  );

  const catalogResponse = await connection.invoke('team_catalog', {}, metadata);
  const catalog = catalogResponse.structuredContent;
  assertModelSummary(catalog);
  const readableContent = catalogResponse.content.map((item) => item.text ?? '').join('\n');
  assert.ok(!readableContent.includes(offline.launcher));
  assert.ok(!readableContent.includes(JSON.stringify(offline.launcher).slice(1, -1)));
  assert.ok(!readableContent.includes(input.instructions));
  assert.ok(catalog.members.some((item) => item.id === changedMember.id));
  assert.ok(catalog.providers.some((item) => item.id === created.id));
  await failTool(accepted, 'team_provider_delete', deleteProvider(reconfigured), metadata);
  await failTool(
    connection,
    'team_member_delete',
    { ...deleteMember(changedMember), confirm: true },
    metadata,
  );
  await failTool(connection, 'team_member_delete', deleteMember(changedMember), metadata);
  assert.equal(connection.elicitations.length, 3);
  assert.ok(connection.elicitations[2].message.includes(changedMember.id));
  assert.ok(connection.elicitations[2].message.includes(changedMember.name));
  await failTool(unsupported, 'team_member_delete', deleteMember(changedMember), metadata);
  assert.equal(members.get(changedMember.id).revision, changedMember.revision);
  const declined = await open({
    confirm: () => ({ action: 'accept', content: { confirm: false } }),
  });
  await failTool(declined, 'team_member_delete', deleteMember(changedMember), metadata);
  assert.equal(members.get(changedMember.id).revision, changedMember.revision);

  const removed = (
    await accepted.invoke('team_member_delete', deleteMember(changedMember), metadata)
  ).structuredContent;
  assert.equal(removed.id, changedMember.id);
  await failTool(connection, 'team_provider_delete', deleteProvider(reconfigured), metadata);
  assert.equal(connection.elicitations.length, 4);
  assert.equal(provider.get(created.id).revision, reconfigured.revision);
  const removedProvider = (
    await accepted.invoke('team_provider_delete', deleteProvider(reconfigured), metadata)
  ).structuredContent;
  assert.equal(removedProvider.id, created.id);
  assertModelSummary(removedProvider);
  const panel = await manage(connection, metadata);
  const reloaded = await panel.call({ action: 'catalog' });
  assert.ok(!reloaded.providers.some((item) => item.id === created.id));
  assert.ok(!reloaded.members.some((item) => item.id === changedMember.id));
  assert.equal(existsSync(offline.marker), false);
  assert.deepEqual(createTeamTasks({ directory, project }).list(), []);
});

test('confirmation cannot delete a member edited in another connection while the prompt is open', async (t) => {
  const { open, members, member, project } = await setupTeam(t);
  const connection = await open({
    confirm: () => {
      members.update(member.id, member.revision, { description: 'concurrent edit' });
      return { action: 'accept', content: { confirm: true } };
    },
  });
  const conflict = await failTool(
    connection,
    'team_member_delete',
    deleteMember(member),
    context(project),
  );
  assert.equal(
    conflict.content[0].text,
    '成员未删除。目标配置已变更，请核对最新信息后重新确认删除。',
  );
  assert.equal(connection.elicitations.length, 1);
  assert.equal(members.get(member.id).description, 'concurrent edit');
  assert.equal(members.get(member.id).revision, member.revision + 1);
});

test('confirmation cannot delete a provider edited in another connection while the prompt is open', async (t) => {
  const { open, provider, project, directory } = await setupTeam(t);
  const original = provider.create(offlineProvider(directory).input);
  const connection = await open({
    confirm: () => {
      provider.update(original.id, original.revision, { name: 'Concurrent edit' });
      return { action: 'accept', content: { confirm: true } };
    },
  });
  const conflict = await failTool(
    connection,
    'team_provider_delete',
    deleteProvider(original),
    context(project),
  );
  assert.equal(
    conflict.content[0].text,
    '提供方未删除。目标配置已变更，请核对最新信息后重新确认删除。',
  );
  assert.equal(connection.elicitations.length, 1);
  assert.equal(provider.get(original.id).name, 'Concurrent edit');
  assert.equal(provider.get(original.id).revision, original.revision + 1);
});

for (const tool of [
  'team_provider_create',
  'team_provider_update',
  'team_provider_delete',
  'team_member_delete',
]) {
  test('cancelling ' + tool + ' prevents a later confirmed write', async (t) => {
    const { open, members, member, provider, project, directory } = await setupTeam(t);
    const offline = offlineProvider(directory);
    const existing = provider.create(offline.input);
    const argumentsByTool = {
      team_provider_create: { ...offline.input, name: 'New provider' },
      team_provider_update: updateProvider(existing, {
        settings: { ...offline.input.settings, args: [offline.launcher, 'changed'] },
      }),
      team_provider_delete: deleteProvider(existing),
      team_member_delete: deleteMember(member),
    };
    const before = { members: members.list(), providers: provider.list() };
    const promptOpened = Promise.withResolvers();
    const confirmation = Promise.withResolvers();
    const connection = await open({
      confirm: async () => {
        promptOpened.resolve();
        return confirmation.promise;
      },
    });
    const cancel = new AbortController();
    const call = connection.client.callTool(
      { name: tool, arguments: argumentsByTool[tool], _meta: context(project) },
      undefined,
      { signal: cancel.signal },
    );

    try {
      await promptOpened.promise;
      cancel.abort();
      await assert.rejects(call, { code: -32001 });
      assert.deepEqual({ members: members.list(), providers: provider.list() }, before);

      confirmation.resolve({ action: 'accept', content: { confirm: true } });
      await delay(50);
      assert.deepEqual({ members: members.list(), providers: provider.list() }, before);
      assert.equal(existsSync(offline.marker), false);
    } finally {
      confirmation.resolve({ action: 'decline' });
    }
  });
}

test('admin task history is scoped to the current project, redacted and protected by references', async (t) => {
  const { connection, member, members, provider, project, other, directory } = await setupTeam(t);
  const metadata = context(project);
  const foreignMetadata = context(other, 'thread-other');
  const local = await readTask(connection, member, metadata, 'local-task', 'local history marker');
  const remote = await readTask(
    connection,
    member,
    foreignMetadata,
    'remote-task',
    'remote history marker',
  );
  const accepted = (
    await connection.invoke(
      'team_review',
      {
        taskId: local.taskId,
        reviewToken: local.reviewToken,
        ...verdict(local.revision),
      },
      metadata,
    )
  ).structuredContent;
  assert.equal(accepted.status, 'accepted');
  const newer = await readTask(
    connection,
    member,
    metadata,
    'next-local',
    'new local history marker',
  );

  const panel = await manage(connection, metadata);
  await failTool(
    connection,
    'team_admin',
    {
      adminToken: local.cardToken,
      command: { action: 'catalog' },
    },
    metadata,
  );
  await failTool(
    connection,
    'team_progress',
    {
      taskId: local.taskId,
      cardToken: panel.adminToken,
    },
    metadata,
  );
  const catalog = await panel.call({ action: 'catalog' });
  const managed = catalog.members.find((item) => item.id === member.id);
  assert.deepEqual(managed.references, { bindings: 2, tasks: 3 });
  assert.equal(catalog.projectName, '项目甲');
  assertPrivateFieldsAbsent(managed, ['projects', 'projectId', 'sessionId', 'path', 'cwd']);
  assert.ok(!JSON.stringify(catalog).includes('项目乙'));

  const filter = { action: 'groups', limit: 1 };
  const history = await panel.call(filter);
  assert.equal(history.hasMore, true);
  assert.deepEqual(
    history.items.map((item) => item.id),
    [newer.taskId],
  );
  assert.equal(history.items[0].tasks[0].status, 'submitted');
  assert.deepEqual(
    history.items[0].tasks.map((item) => item.id),
    [newer.taskId],
  );
  assert.equal(history.items[0].tasks[0].memberId, member.id);
  assertPrivateFieldsAbsent(history, [
    'projectId',
    'sessionId',
    'snapshot',
    'reviewToken',
    'request',
    'delivery',
  ]);
  const [latest] = history.items;
  const first = await panel.call({
    ...filter,
    after: { createdAt: latest.createdAt, id: latest.id },
  });
  assert.equal(first.hasMore, false);
  assert.deepEqual(
    first.items.map((item) => item.id),
    [local.taskId],
  );
  const [last] = first.items;
  assert.deepEqual(
    (await panel.call({ ...filter, after: { createdAt: last.createdAt, id: last.id } })).items,
    [],
  );
  assert.deepEqual(
    (await panel.call({ ...filter, status: 'submitted' })).items.map((item) => item.id),
    [newer.taskId],
  );
  assert.deepEqual(
    (await panel.call({ ...filter, status: 'accepted' })).items.map((item) => item.id),
    [local.taskId],
  );
  const detail = await panel.call({ action: 'detail', taskId: local.taskId });
  assert.equal(detail.id, local.taskId);
  assert.equal(detail.request.instructions, 'local history marker');
  assert.match(detail.delivery.content, /local history marker/u);
  assert.equal(detail.review.summary, verdict(local.revision).summary);
  assertPrivateFieldsAbsent(detail, [
    'projectId',
    'origin',
    'sessionId',
    'providerId',
    'snapshot',
    'reviewToken',
  ]);
  assert.ok(!JSON.stringify(detail).includes('remote history marker'));
  await panel.fail({ action: 'detail', taskId: remote.taskId });
  await panel.fail({ ...filter, project: other });

  const foreign = await manage(connection, foreignMetadata);
  const foreignHistory = await foreign.call(filter);
  assert.deepEqual(
    foreignHistory.items.map((item) => item.id),
    [remote.taskId],
  );
  await foreign.fail({ action: 'detail', taskId: local.taskId });
  const globalPanel = await manage(connection, { threadId: 'no-project' });
  await globalPanel.fail(filter);
  await globalPanel.fail({ action: 'detail', taskId: local.taskId });
  await panel.fail({ action: 'deleteMember', ...deleteMember(member) });
  await panel.fail({
    action: 'deleteProvider',
    ...deleteProvider(provider.get(defaultProviderId)),
  });
  const offline = offlineProvider(directory);
  const additional = await panel.call({ action: 'createProvider', input: offline.input });
  await panel.fail({
    action: 'updateMember',
    ...updateMember(member, { providerId: additional.id }),
  });
  const currentProvider = provider.get(defaultProviderId);
  const bindings = members.bindings(member.id);
  const changedProvider = await panel.call({
    action: 'updateProvider',
    ...updateProvider(currentProvider, {
      settings: { ...currentProvider.settings, entryPath: offline.launcher },
    }),
  });
  assert.equal(changedProvider.revision, currentProvider.revision + 1);
  assert.equal(changedProvider.settings.entryPath, offline.launcher);
  await panel.call({ action: 'deleteProvider', ...deleteProvider(additional) });
  assert.deepEqual(members.get(member.id), member);
  assert.deepEqual(provider.get(defaultProviderId), changedProvider);
  assert.equal(existsSync(offline.marker), false);
  assert.deepEqual(members.bindings(member.id), bindings);
  const ownTasks = createTeamTasks({ directory, project }).list();
  assert.deepEqual(
    ownTasks.map((item) => item.id),
    [newer.taskId, local.taskId],
  );
  assert.deepEqual(
    createTeamTasks({ directory, project: other })
      .list()
      .map((item) => item.id),
    [remote.taskId],
  );
});

test('a generic ACP provider with task history cannot change its launcher or be removed', async (t) => {
  const { connection, members, provider, project, directory } = await setupTeam(t);
  const metadata = context(project);
  const panel = await manage(connection, metadata);
  const offline = offlineProvider(directory);
  const local = await panel.call({
    action: 'createProvider',
    input: {
      ...offline.input,
      settings: {
        ...offline.input.settings,
        args: [
          provider.get(defaultProviderId).settings.entryPath,
          'normal',
          join(directory, 'local-trace.ndjson'),
        ],
      },
    },
  });
  const member = await panel.call({
    action: 'createMember',
    input: memberInput('Local ACP position', { providerId: local.id }),
  });
  const task = await readTask(connection, member, metadata, 'local-acp', 'generic ACP task marker');
  const bindings = members.bindings(member.id);
  assert.equal(bindings.length, 1);
  await panel.fail({
    action: 'updateProvider',
    ...updateProvider(local, { settings: offline.input.settings }),
  });
  await panel.fail({ action: 'deleteProvider', ...deleteProvider(local) });
  await panel.fail({ action: 'deleteMember', ...deleteMember(member) });
  assert.deepEqual(provider.get(local.id), local);
  assert.deepEqual(members.bindings(member.id), bindings);
  assert.equal(existsSync(offline.marker), false);
  assert.deepEqual(
    createTeamTasks({ directory, project })
      .list()
      .map((item) => item.id),
    [task.taskId],
  );
});

test('explicit panel diagnostics query the selected provider without delegating or binding a member', async (t) => {
  const { connection, member, members, project, directory } = await setupTeam(t);
  const panel = await manage(connection, context(project));
  const providerId = defaultProviderId;
  const expectedRevision = (await panel.call({ action: 'catalog' })).providers.find(
    (p) => p.id === providerId,
  ).revision;
  const health = await panel.call({ action: 'testConnection', providerId, expectedRevision });
  assert.deepEqual(health, { protocolVersion: 1, canResume: true, canClose: true });
  const { options } = await panel.call({
    action: 'discoverOptions',
    providerId,
    expectedRevision,
    modelId: 'model-large',
  });
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-large');
  assert.deepEqual(options.find((item) => item.id === 'reasoning_effort').choices, [
    { value: '', name: 'Provider default' },
    { value: 'max', name: 'Max' },
  ]);
  assert.deepEqual(members.bindings(member.id), []);
  assert.deepEqual(createTeamTasks({ directory, project }).list(), []);
});
