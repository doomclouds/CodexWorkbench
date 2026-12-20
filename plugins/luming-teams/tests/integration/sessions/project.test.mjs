import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { memberInput } from '../../support/member.mjs';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-project-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const project = join(directory, '工作树 A');
  const other = join(directory, '工作树 B');
  const alias = join(directory, 'alias');
  mkdirSync(project);
  mkdirSync(other);
  symlinkSync(project, alias, 'junction');
  const entryPath = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
  const start = () => createTeamSessions({ directory });

  const { members, provider } = createTeamConfiguration(directory);
  const initial = provider.get(defaultProviderId);
  provider.update(initial.id, initial.revision, { settings: { ...initial.settings, entryPath } });

  return { start, project, other, alias, directory, entryPath, members, provider };
}

test('malformed member IDs cannot alias a valid binding or create a separate lock', async (t) => {
  const { start, project, directory, members } = setup(t);
  const service = start();
  const target = { project, memberId: members.create(memberInput('x\uFFFD')).id };
  const initial = await service.inspect(target);
  const locks = join(directory, 'locks');
  const before = readdirSync(locks);
  for (const memberId of ['x\uD800', 'x\uD801', 'x\uDC00']) {
    await assert.rejects(service.prompt({ project, memberId }, 'no dispatch'), /member ID/);
  }
  assert.deepEqual(readdirSync(locks), before);
  assert.deepEqual((await start().inspect(target)).binding, initial.binding);
  const valid = await start().inspect({
    project,
    memberId: members.create(memberInput('x\uD800\uDC00')).id,
  });
  assert.notEqual(valid.binding.sessionId, initial.binding.sessionId);
});

test(
  'Windows project roots require a drive or UNC share',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const { start, project, members } = setup(t);
    const service = start();
    const rooted = project.slice(2);
    for (const path of [rooted, rooted.replaceAll('\\', '/')]) {
      await assert.rejects(
        service.prompt({ project: path, memberId: 'A' }, 'no dispatch'),
        /absolute project/,
      );
    }
    const target = { project, memberId: members.create(memberInput()).id };
    const initial = await service.inspect(target);
    const other = await service.inspect({ ...target, project: project.replaceAll('\\', '/') });
    assert.deepEqual(other.binding, initial.binding);
  },
);

test(
  'Windows DSH entries require a drive or UNC share',
  { skip: process.platform !== 'win32' },
  (t) => {
    const { entryPath, provider } = setup(t);
    const rooted = entryPath.slice(2);
    for (const path of [rooted, rooted.replaceAll('\\', '/'), 'D:entry.js']) {
      const initial = provider.get(defaultProviderId);
      assert.throws(
        () =>
          provider.update(initial.id, initial.revision, {
            settings: { ...initial.settings, entryPath: path },
          }),
        /absolute provider/,
      );
    }
    for (const path of [entryPath, '\\\\server\\share\\bin.js', '//server/share/bin.js']) {
      const initial = provider.get(defaultProviderId);
      assert.doesNotThrow(() =>
        provider.update(initial.id, initial.revision, {
          settings: { ...initial.settings, entryPath: path },
        }),
      );
    }
  },
);

test('diagnostics and existing session services follow saved launcher changes', async (t) => {
  const { start, project, directory, members, provider, entryPath } = setup(t);
  const service = start();
  const target = { project, memberId: members.create(memberInput()).id };
  assert.equal((await provider.testConnection(defaultProviderId)).protocolVersion, 1);
  assert.equal(
    (await provider.discoverOptions(defaultProviderId)).find((item) => item.id === 'model')
      .currentValue,
    'model-small',
  );
  const initial = await service.inspect(target);

  const old = provider.get(defaultProviderId);
  const edited = provider.update(old.id, old.revision, {
    settings: { ...old.settings, entryPath: join(directory, 'missing.js') },
  });
  await assert.rejects(provider.testConnection(defaultProviderId), /does not point to a file/);
  await assert.rejects(service.inspect(target));

  provider.update(edited.id, edited.revision, { settings: { ...edited.settings, entryPath } });
  assert.deepEqual((await service.inspect(target)).binding, initial.binding);
});

test('a new service resumes through a directory alias, separating members and working trees', async (t) => {
  const { start, project, other, alias, members } = setup(t);
  const member = members.create(
    memberInput('A', {
      modelId: 'model-large',
      reasoningEffort: 'high',
    }),
  );
  const target = { project, memberId: member.id };
  const first = await start().prompt(target, 'first');
  assert.equal(
    first.reply.text,
    'fixture: 当前职位\nA\n\n当前职责\n遵守项目规范。\n\n本次任务\nfirst',
  );
  assert.equal(first.options.find((item) => item.id === 'reasoning_effort').currentValue, 'high');
  const [sibling, otherTree] = await Promise.all([
    start().inspect({ ...target, memberId: members.create(memberInput('B')).id }),
    start().inspect({ ...target, project: other }),
  ]);
  assert.equal(new Set([first, sibling, otherTree].map((item) => item.binding.sessionId)).size, 3);
  const resumed = await start().prompt({ ...target, project: alias }, 'second');
  assert.deepEqual(resumed.binding, first.binding);
  assert.equal(resumed.reply.text, first.reply.text.replace('first', 'second'));
});

test('local ACP members use distinct provider IDs and resume across service instances', async (t) => {
  const { start, project, directory, entryPath, members, provider } = setup(t);
  const providers = ['first', 'second'].map((name) => {
    const trace = join(directory, name + ' local trace.ndjson');
    const local = provider.create({
      kind: 'acp',
      name,
      enabled: true,
      settings: {
        entryPath: process.execPath,
        args: [entryPath, 'permission', trace],
        controlTimeoutMs: 5000,
        promptTimeoutMs: 5000,
      },
    });
    const member = members.create(
      memberInput(name, {
        providerId: local.id,
        modelId: 'model-large',
        reasoningEffort: 'high',
      }),
    );

    return {
      local,
      target: { project, memberId: member.id },
      messages: () => readFileSync(trace, 'utf8').trim().split('\n').map(JSON.parse),
    };
  });
  const [first, second] = providers;
  const opened = await Promise.all(providers.map(({ target }) => start().prompt(target, 'once')));
  assert.equal(opened[0].binding.sessionId, opened[1].binding.sessionId);
  assert.notEqual(opened[0].binding.providerId, opened[1].binding.providerId);
  assert.equal(opened[0].binding.providerId, first.local.id);
  assert.equal(opened[1].binding.providerId, second.local.id);
  const resumed = await start().prompt(first.target, 'twice');
  assert.deepEqual(resumed.binding, opened[0].binding);
  assert.ok(resumed.reply.text.endsWith('twice'));
  assert.equal(
    resumed.options.find((option) => option.id === 'reasoning_effort').currentValue,
    'high',
  );

  const calls = ({ messages }, method) => messages().filter((item) => item.method === method);
  assert.equal(calls(first, 'session/new').length, 1);
  assert.equal(calls(first, 'session/resume').length, 1);
  assert.equal(calls(first, 'session/prompt').length, 2);
  assert.equal(calls(second, 'session/resume').length, 0);
  assert.equal(calls(second, 'session/prompt').length, 1);
  await assert.rejects(
    start().prompt(first.target, 'unapproved writing', 'workspace-write'),
    /Workspace write access denied/,
  );
  assert.equal(calls(first, 'session/prompt').length, 2);
  assert.equal(
    first
      .messages()
      .filter(
        (message) =>
          message.id === 'fixture-permission' && message.result?.outcome?.outcome === 'cancelled',
      ).length,
    2,
  );
});

test('rejects invalid inputs, preserves a binding after an unavailable model', async (t) => {
  const { start, project, members } = setup(t);
  const member = members.create(memberInput('tester'));
  const target = { project, memberId: member.id };
  const service = start();
  await assert.rejects(service.prompt(target, '   '), /nonempty prompt/);
  await assert.rejects(service.prompt({ ...target, memberId: '' }, 'go'), /member ID/);
  await assert.rejects(service.prompt({ ...target, project: '.' }, 'go'), /absolute project/);
  await assert.rejects(
    service.prompt({ ...target, project: import.meta.filename }, 'go'),
    /project directory/,
  );
  const initial = await service.inspect(target);
  members.update(member.id, member.revision, { modelId: 'missing' });
  await assert.rejects(service.prompt(target, 'go'), /Unavailable/);
  assert.deepEqual((await start().inspect(target)).binding, initial.binding);
});

test('only an explicitly authorized writing task opens a writable DSH session', async (t) => {
  const { start, project, directory, members, provider } = setup(t);
  const trace = join(directory, 'permission-trace.ndjson');
  const originalTrace = process.env.LUMING_ACP_FIXTURE_PERMISSION_TRACE;
  process.env.LUMING_ACP_FIXTURE_PERMISSION_TRACE = trace;
  t.after(() => {
    if (originalTrace === undefined) {
      delete process.env.LUMING_ACP_FIXTURE_PERMISSION_TRACE;
    } else {
      process.env.LUMING_ACP_FIXTURE_PERMISSION_TRACE = originalTrace;
    }
  });

  const service = start();
  const member = members.create(memberInput());
  const target = { project, memberId: member.id };
  const writing = 'workspace-write';
  const accessDenied = /Workspace write access denied/;
  await assert.rejects(service.prompt(target, 'unapproved', writing), accessDenied);
  assert.equal(existsSync(trace), false);
  assert.deepEqual(members.bindings(member.id), []);

  const initialProvider = provider.get(defaultProviderId);
  const writableProvider = provider.update(initialProvider.id, initialProvider.revision, {
    settings: { ...initialProvider.settings, permissionMode: writing },
  });
  await assert.rejects(service.prompt(target, 'provider only', writing), accessDenied);
  assert.equal(existsSync(trace), false);

  const writableMember = members.update(member.id, member.revision, { permissionMode: writing });
  const read = await service.prompt(target, 'read-only by default');
  assert.equal(read.binding.permissionMode, 'read-only');
  const write = await service.prompt(target, 'authorized', writing);
  assert.equal(write.binding.permissionMode, writing);
  assert.notEqual(write.binding.sessionId, read.binding.sessionId);
  const resumed = await start().prompt(target, 'same permission', writing);
  assert.deepEqual(resumed.binding, write.binding);

  members.update(writableMember.id, writableMember.revision, { permissionMode: 'read-only' });
  await assert.rejects(service.prompt(target, 'permission revoked', writing), accessDenied);
  assert.deepEqual(members.bindings(member.id), [write.binding]);
  const restored = await service.prompt(target, 'read after revoke');
  assert.equal(restored.binding.permissionMode, 'read-only');
  assert.notEqual(restored.binding.sessionId, write.binding.sessionId);
  assert.deepEqual(members.bindings(member.id), [restored.binding]);
  provider.update(writableProvider.id, writableProvider.revision, {
    settings: { ...writableProvider.settings, permissionMode: 'read-only' },
  });
  const launches = readFileSync(trace, 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(
    launches.map(({ permissionMode }) => permissionMode),
    ['read-only', writing, writing, 'read-only'],
  );
  assert.ok(launches.every(({ patchPath }) => !existsSync(patchPath)));
});

test('revocation while a writable session is opening preserves the existing binding and prevents dispatch', async (t) => {
  const { start, project, directory, members, provider } = setup(t);
  const initialProvider = provider.get(defaultProviderId);
  provider.update(initialProvider.id, initialProvider.revision, {
    settings: { ...initialProvider.settings, permissionMode: 'workspace-write' },
  });
  const member = members.create(memberInput('writer', { permissionMode: 'workspace-write' }));
  const target = { project, memberId: member.id };
  const initial = await start().prompt(target, 'read-only');
  const trace = join(directory, 'opening-trace.ndjson');
  const originalTrace = process.env.LUMING_ACP_FIXTURE_PHASE_TRACE;
  process.env.LUMING_ACP_FIXTURE_PHASE_TRACE = trace;
  t.after(() => {
    if (originalTrace === undefined) {
      delete process.env.LUMING_ACP_FIXTURE_PHASE_TRACE;
    } else {
      process.env.LUMING_ACP_FIXTURE_PHASE_TRACE = originalTrace;
    }
  });
  writeFileSync(trace + '.initialize', '');
  const pending = assert.rejects(
    start().prompt(target, 'must not dispatch', 'workspace-write'),
    /startup settings changed/,
  );
  const requests = () =>
    existsSync(trace)
      ? readFileSync(trace, 'utf8')
          .trim()
          .split('\n')
          .map(JSON.parse)
          .map(({ method }) => method)
          .filter(Boolean)
      : [];

  try {
    const deadline = Date.now() + 4000;
    while (!requests().includes('session/new') && Date.now() < deadline) {
      await delay(10);
    }
    assert.ok(requests().includes('session/new'));
    members.update(member.id, member.revision, { permissionMode: 'read-only' });
  } finally {
    writeFileSync(trace + '.open', '');
  }
  await pending;
  assert.deepEqual(members.bindings(member.id), [initial.binding]);
  assert.equal(requests().includes('session/prompt'), false);
});
