import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';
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
  const initial = provider.get();
  provider.update(initial.revision, { settings: { ...initial.settings, entryPath } });

  return { start, project, other, alias, directory, entryPath, members, provider };
}

test('malformed member IDs cannot alias a valid binding or create a separate lock', async (t) => {
  const { start, project, directory, members } = setup(t);
  for (const id of ['x\uFFFD', 'x\uD800\uDC00']) {
    createSessionStore(directory).insert({
      key: { projectId: project, memberId: id },
      providerId: 'deepseek-harness',
      sessionId: id,
    });
    members.adopt(id, memberInput(id));
  }
  const service = start();
  const target = { project, memberId: 'x\uFFFD' };
  const initial = await service.inspect(target);
  const locks = join(directory, 'locks');
  const before = readdirSync(locks);
  for (const memberId of ['x\uD800', 'x\uD801', 'x\uDC00']) {
    await assert.rejects(service.prompt({ project, memberId }, 'no dispatch'), /member ID/);
  }
  assert.deepEqual(readdirSync(locks), before);
  assert.deepEqual((await start().inspect(target)).binding, initial.binding);
  const valid = await start().inspect({ project, memberId: 'x\uD800\uDC00' });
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
      const initial = provider.get();
      assert.throws(
        () =>
          provider.update(initial.revision, { settings: { ...initial.settings, entryPath: path } }),
        /absolute DSH/,
      );
    }
    for (const path of [entryPath, '\\\\server\\share\\bin.js', '//server/share/bin.js']) {
      const initial = provider.get();
      assert.doesNotThrow(() =>
        provider.update(initial.revision, { settings: { ...initial.settings, entryPath: path } }),
      );
    }
  },
);

test('the removed launcher option reports how to migrate instead of selecting an entry', (t) => {
  const { directory, entryPath } = setup(t);
  for (const entry of [join(directory, 'other-launcher.js'), entryPath, undefined]) {
    assert.throws(
      () => createTeamSessions({ directory, dshEntry: entry }),
      /dshEntry.*provider.*entryPath/,
    );
  }
});

test('diagnostics and existing session services follow saved launcher changes', async (t) => {
  const { start, project, directory, members, provider, entryPath } = setup(t);
  const service = start();
  const target = { project, memberId: members.create(memberInput()).id };
  assert.equal((await provider.testConnection()).protocolVersion, 1);
  assert.equal(
    (await provider.discoverOptions()).find((item) => item.id === 'model').currentValue,
    'model-small',
  );
  const initial = await service.inspect(target);

  const old = provider.get();
  const edited = provider.update(old.revision, {
    settings: { ...old.settings, entryPath: join(directory, 'missing.js') },
  });
  await assert.rejects(provider.testConnection(), /does not point to a file/);
  await assert.rejects(service.inspect(target));

  provider.update(edited.revision, { settings: { ...edited.settings, entryPath } });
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
