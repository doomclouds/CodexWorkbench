import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFullyQualifiedPath } from '../../../src/core/projects/paths.ts';

test('absolute roots follow the target platform without consulting its working directory', () => {
  for (const path of ['/work', '/']) {
    assert.equal(isFullyQualifiedPath(path, '/'), true);
    assert.equal(isFullyQualifiedPath(path, '\\'), false);
  }
  for (const path of ['C:/work', 'D:\\', '\\\\server\\share', '//server/share/dir']) {
    assert.equal(isFullyQualifiedPath(path, '\\'), true);
  }
  for (const path of ['work', 'D:work', '\\work', '//server', '//server/']) {
    assert.equal(isFullyQualifiedPath(path, '\\'), false);
  }
  assert.equal(isFullyQualifiedPath('D:/work', '/'), false);
});
