import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const cwd = resolve(import.meta.dirname, '../..');
const { scripts } = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));

function selected(command) {
  const pattern = /^node --test "([^"]+)"$/.exec(command)?.[1];
  assert.ok(pattern, 'Expected one explicit Node test glob');

  return globSync(pattern, { cwd });
}

test('offline tests are discoverable and live probes stay out of default runs', () => {
  const discovered = globSync('tests/**/*.{test,spec}.{js,cjs,mjs,ts,cts,mts,tsx,jsx}', { cwd });
  const offline = discovered.filter(
    (path) => !path.replaceAll('\\', '/').startsWith('tests/live/'),
  );
  assert.deepEqual(new Set(selected(scripts.test)), new Set(offline));
  const groups = ['lint', 'unit', 'integration'].flatMap((group) =>
    selected(scripts['test:' + group]),
  );
  assert.equal(groups.length, offline.length);
  assert.deepEqual(new Set(groups), new Set(offline));
});
