import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamSessions } from '../../../src/bootstrap/sessions.ts';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-project-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const project = join(directory, '工作树 A');
  const other = join(directory, '工作树 B');
  const alias = join(directory, 'alias');
  mkdirSync(project);
  mkdirSync(other);
  symlinkSync(project, alias, 'junction');
  const dshEntry = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
  const start = () => createTeamSessions({ directory, dshEntry });

  return { start, project, other, alias };
}

test('a new service resumes through a directory alias, separating members and working trees', async (t) => {
  const { start, project, other, alias } = setup(t);
  const target = { project, memberId: 'A' };
  const first = await start().prompt(target, 'first', {
    model: 'model-large',
    reasoningEffort: 'high',
  });
  assert.equal(first.reply.text, 'fixture: first');
  assert.equal(first.options.find((item) => item.id === 'reasoning_effort').currentValue, 'high');
  const [sibling, otherTree] = await Promise.all([
    start().inspect({ ...target, memberId: 'B' }),
    start().inspect({ ...target, project: other }),
  ]);
  assert.equal(new Set([first, sibling, otherTree].map((item) => item.binding.sessionId)).size, 3);
  const resumed = await start().prompt({ ...target, project: alias }, 'second');
  assert.deepEqual(resumed.binding, first.binding);
  assert.equal(resumed.reply.text, 'fixture: second');
});

test('rejects invalid inputs, preserves a binding after an unavailable model', async (t) => {
  const { start, project } = setup(t);
  const target = { project, memberId: 'tester' };
  const service = start();
  await assert.rejects(service.prompt(target, '   '), /nonempty prompt/);
  await assert.rejects(service.prompt({ ...target, memberId: '' }, 'go'), /member ID/);
  await assert.rejects(service.prompt({ ...target, project: '.' }, 'go'), /absolute project/);
  await assert.rejects(
    service.prompt({ ...target, project: import.meta.filename }, 'go'),
    /project directory/,
  );
  const initial = await service.inspect(target);
  await assert.rejects(service.prompt(target, 'go', { model: 'missing' }), /Unavailable/);
  assert.deepEqual((await start().inspect(target)).binding, initial.binding);
});
