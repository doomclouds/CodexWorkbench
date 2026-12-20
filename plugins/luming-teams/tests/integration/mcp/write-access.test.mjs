import assert from 'node:assert/strict';
import { test } from 'node:test';
import { context, setupTeam, failTool, settled, waitFor } from '../../support/mcp.mjs';
import { memberInput } from '../../support/member.mjs';
import { request } from '../../support/task.mjs';

const write = 'workspace-write';
const scope = { access: write, paths: ['src'] };
const confirm = async () => ({ action: 'accept', content: { confirm: true } });

test('the provider ceiling, member default and explicit task scope must all authorize a write', async (t) => {
  const { connection, member, members, provider, project, open } = await setupTeam(t);
  const meta = context(project);
  const before = provider.get(member.providerId);
  async function readPermission() {
    const resource = await connection.client.readResource({
      uri: 'luming-teams://members/' + member.id,
    });

    return JSON.parse(resource.contents[0].text).permissionMode;
  }
  assert.equal(await readPermission(), undefined);
  const change = {
    providerId: before.id,
    expectedRevision: before.revision,
    changes: { settings: { ...before.settings, permissionMode: write } },
  };
  await failTool(connection, 'team_provider_update', change, meta);
  assert.equal(provider.get(before.id).settings.permissionMode, undefined);
  const editor = await open({ confirm });
  await editor.invoke('team_provider_update', change, meta);
  assert.equal(await readPermission(), undefined);
  assert.match(editor.elicitations[0].message, /写文件/u);
  const input = request(member.id, 'edit', { scope });
  await failTool(connection, 'team_start', input, meta);
  assert.equal(members.references(member.id).tasks, 0);
  const update = {
    memberId: member.id,
    expectedRevision: member.revision,
    changes: { permissionMode: write },
  };
  await failTool(connection, 'team_member_update', update, meta);
  assert.equal(members.get(member.id).permissionMode, undefined);
  await editor.invoke('team_member_update', update, meta);
  assert.equal(editor.elicitations.length, 2);
  assert.equal(await readPermission(), write);
  const first = await connection.invoke('team_start', input, meta);
  const done = await waitFor(connection, first.structuredContent.taskId, meta, settled);
  assert.equal(done.status, 'submitted');
  assert.equal(done.scope.access, write);
  const previous = members.bindings(member.id)[0];
  assert.equal(previous.permissionMode, write);
  const next = await connection.invoke('team_start', request(member.id, 'review'), meta);
  const readonly = await waitFor(connection, next.structuredContent.taskId, meta, settled);
  assert.equal(readonly.status, 'submitted');
  const replacement = members.bindings(member.id)[0];
  assert.equal(replacement.permissionMode, 'read-only');
  assert.notEqual(replacement.sessionId, previous.sessionId);
  const enabled = provider.get(member.providerId);
  provider.update(enabled.id, enabled.revision, { settings: before.settings });
  assert.equal(await readPermission(), undefined);
  await failTool(connection, 'team_start', { ...input, requestId: 'no-new-writes' }, meta);
  const replay = await connection.invoke('team_start', input, meta);
  assert.equal(replay.structuredContent.taskId, done.taskId);
  assert.equal(members.references(member.id).tasks, 2);
});

test('a writable batch rolls back unauthorized items and rechecks queued work after downgrade', async (t) => {
  const { connection, member, members, provider, project } = await setupTeam(t);
  const before = provider.get(member.providerId);
  const current = provider.update(before.id, before.revision, {
    settings: { ...before.settings, permissionMode: write },
  });
  const author = members.create(memberInput('写入成员', { permissionMode: write }));
  const meta = context(project);
  await failTool(
    connection,
    'team_start_group',
    {
      title: '分组',
      tasks: [request(author.id, 'ok', { scope }), request(member.id, 'bad', { scope })],
    },
    meta,
  );
  assert.equal(members.references(author.id).tasks, 0);
  const active = await connection.invoke(
    'team_start',
    request(author.id, 'first', { instructions: '[[cancel-me]]' }),
    meta,
  );
  const id = active.structuredContent.taskId;
  await waitFor(connection, id, meta, (x) => x.phase === 'tool_call');
  const queued = await connection.invoke(
    'team_start',
    request(author.id, 'queued', { scope }),
    meta,
  );
  provider.update(current.id, current.revision, { settings: before.settings });
  await connection.invoke('team_cancel', { taskId: id }, meta);
  const task = await waitFor(connection, queued.structuredContent.taskId, meta, settled);
  assert.equal(task.status, 'failed');
  assert.equal(task.errorCode, 'write_denied');
  assert.equal(members.bindings(author.id)[0].permissionMode, 'read-only');
  assert.equal(members.copy(author.id, '副本').permissionMode, undefined);
});
