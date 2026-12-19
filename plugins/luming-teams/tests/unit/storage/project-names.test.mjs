import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { projectNames } from '../../../src/storage/projects.ts';

function identity(root, inode) {
  return JSON.stringify([root, '1', String(inode), '1']);
}

test('project labels reserve real names before numbering older identities', () => {
  const root = resolve('/src/app');
  const previous = identity(root, 1);
  const current = identity(root, 2);
  const history = identity(root + '（历史 1）', 3);
  const record = identity(root + '（记录 1）', 4);
  const ids = new Set([previous, current, history, record]);
  const names = projectNames(ids, current);
  assert.equal(names.get(current), 'app');
  assert.equal(names.get(history), 'app（历史 1）');
  assert.equal(names.get(previous), 'app（历史 2）');

  const global = projectNames(ids);
  assert.equal(global.get(record), 'app（记录 1）');
  assert.equal(global.get(previous), 'app（记录 2）');
  assert.equal(global.get(current), 'app（记录 3）');
  assert.deepEqual(projectNames(new Set([...ids].reverse())), global);
});

test(
  'identical paths on different drives omit shared parent directories',
  {
    skip: process.platform !== 'win32',
  },
  () => {
    const first = identity(join('C:/', 'Users', 'Owner', 'src', 'app'), 1);
    const second = identity(join('D:/', 'Users', 'Owner', 'src', 'app'), 2);
    const ids = new Set([second, first]);
    const names = projectNames(ids);
    assert.equal(names.get(first), 'app（记录 1）');
    assert.equal(names.get(second), 'app（记录 2）');
    const local = projectNames(ids, first);
    assert.equal(local.get(first), 'app');
    assert.equal(local.get(second), 'app（记录 1）');
  },
);
