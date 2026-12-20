import assert from 'node:assert/strict';
import { join, parse, resolve } from 'node:path';
import { test } from 'node:test';
import { projectName } from '../../../src/storage/projects.ts';

function identity(root, inode) {
  return JSON.stringify([root, '1', String(inode), '1']);
}

test('current project name displays only the final directory component', () => {
  const root = resolve('qa', 'app');
  const replacement = resolve('release', 'app');
  for (const id of [identity(root, 1), identity(root, 2), identity(replacement, 3)]) {
    assert.equal(projectName(id), 'app');
  }
  assert.equal(projectName(identity(join(root, '工场'), 4)), '工场');
  assert.equal(projectName(identity(parse(root).root, 5)), '根目录');
});

test('malformed project identity does not return a directory name', () => {
  assert.throws(() => projectName(JSON.stringify([123])), /Invalid project identity/);
});
