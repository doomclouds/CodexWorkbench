import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { teamsVersion } from '../../src/contracts/version.ts';

const cwd = resolve(import.meta.dirname, '../..');
const { scripts, version } = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));

test('both MCP Apps and the server use the marketplace and workspace version', () => {
  const plugin = JSON.parse(readFileSync(resolve(cwd, 'plugin.json'), 'utf8'));
  assert.equal(teamsVersion, plugin.version);
  assert.equal(version, plugin.version);
});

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

test('Oxlint scans source, tests, lint rules, E2E and root scripts', () => {
  const commands = scripts.lint.split(' && ').filter((part) => part.startsWith('oxlint '));
  assert.ok(commands.length, 'Expected Oxlint in the lint script');
  const manifest = fileURLToPath(import.meta.resolve('oxlint/package.json'));
  const { bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  const executable = resolve(dirname(manifest), bin.oxlint);
  const scanned = new Set(
    commands.flatMap((command) => {
      const args = command.split(' ').slice(1);
      const actual = execFileSync(process.execPath, [executable, '--debug', 'files', ...args], {
        cwd,
        encoding: 'utf8',
      });

      return actual
        .trim()
        .split(/\r?\n/u)
        .map((path) => path.replaceAll('\\', '/'));
    }),
  );
  const extensions = '{js,jsx,mjs,cjs,ts,tsx,mts,cts}';
  const expected = globSync(['{src,tests,lint,e2e}/**/*.' + extensions, '*.' + extensions], {
    cwd,
  });
  const missing = expected
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => !scanned.has(path));

  assert.deepEqual(missing, [], 'Oxlint must scan every development script');
});
