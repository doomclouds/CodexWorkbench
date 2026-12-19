import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const check = fileURLToPath(new URL('./check-marketplace-runtime.mjs', import.meta.url));
const studioAsset = 'plugins/luming-studio-ii/runtime/web/assets/index-oldhash.js';
const studioServer = 'plugins/luming-studio-ii/runtime/server.mjs';
const teamsServer = 'plugins/luming-teams/runtime/server.mjs';

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' });
}

function verify(root, ...args) {
  const result = spawnSync(process.execPath, [check, ...args], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);

  return result;
}

async function write(root, path, text) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'codex marketplace runtime 测试-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.name', 'Runtime Check Test');
  git(root, 'config', 'user.email', 'runtime-check@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.hooksPath', join(root, '.git', 'disabled-hooks'));
  await write(root, '.gitignore', '*.local\n');
  await write(root, studioAsset, 'export const asset = 1;\n');
  await write(root, studioServer, 'export const server = 1;\n');
  await write(root, teamsServer, 'export const teams = 1;\n');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '--message', 'Add packaged runtime');

  return root;
}

test('accepts clean runtimes and excludes ignored paths and paths outside the packages', async (t) => {
  const root = await fixture(t);
  const clean = verify(root);
  assert.equal(clean.status, 0, clean.stderr);

  await write(root, 'plugins/luming-studio-ii/runtime/build.local', 'ignored');
  await write(root, 'plugins/luming-studio-ii/runtime-draft/index-not-a-runtime.js', 'outside');
  await write(root, 'plugins/luming-studio-ii/apps/server/src/bootstrap/index.ts', 'outside');
  await write(root, 'plugins/luming-teams/runtime-draft/server.mjs', 'outside');
  const unrelated = verify(root);
  assert.equal(unrelated.status, 0, unrelated.stderr);
});

test('reports changed and deleted tracked files in the marketplace runtime', async (t) => {
  const root = await fixture(t);
  await write(root, studioServer, 'export const server = 2;\n');
  await rm(join(root, teamsServer));
  await rm(join(root, studioAsset));

  const result = verify(root);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes(' M ' + studioServer), result.stderr);
  assert.ok(result.stderr.includes(' D ' + teamsServer), result.stderr);
  assert.ok(result.stderr.includes(' D ' + studioAsset), result.stderr);
});

test('reports an untracked hashed file and a file in an untracked nested directory', async (t) => {
  const root = await fixture(t);
  const asset = 'plugins/luming-studio-ii/runtime/web/assets/index-newhash.js';
  const lazy = 'plugins/luming-studio-ii/runtime/web/lazy chunks 图解/preview-newhash.js';
  await write(root, asset, 'export const asset = 2;\n');
  await write(root, lazy, 'export const preview = 1;\n');
  const teamsExtra = 'plugins/luming-teams/runtime/untracked.mjs';
  await write(root, teamsExtra, 'export const extra = 1;\n');

  const result = verify(join(root, 'plugins', 'luming-studio-ii'));
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes('?? ' + asset), result.stderr);
  assert.ok(result.stderr.includes('?? ' + lazy), result.stderr);
  assert.ok(result.stderr.includes('?? ' + teamsExtra), result.stderr);
});

test('requires a clean HEAD by default and accepts staged runtime as a local candidate', async (t) => {
  const root = await fixture(t);
  const asset = 'plugins/luming-studio-ii/runtime/web/assets/index-newhash.js';
  await write(root, asset, 'export const asset = 2;\n');
  await rm(join(root, studioAsset));
  await write(root, teamsServer, 'export const teams = 2;\n');
  git(root, 'add', '--all', '--', 'plugins/luming-studio-ii/runtime', teamsServer);

  const fromHead = verify(root);
  assert.equal(fromHead.status, 1, fromHead.stderr);
  assert.ok(fromHead.stderr.includes('A  ' + asset), fromHead.stderr);
  assert.ok(fromHead.stderr.includes('D  ' + studioAsset), fromHead.stderr);
  assert.ok(fromHead.stderr.includes('M  ' + teamsServer), fromHead.stderr);

  const fromIndex = verify(root, '--index');
  assert.equal(fromIndex.status, 0, fromIndex.stderr);

  await write(root, asset, 'export const asset = 3;\n');
  await write(root, teamsServer, 'export const teams = 3;\n');
  const partiallyStaged = verify(root, '--index');
  assert.equal(partiallyStaged.status, 1, partiallyStaged.stderr);
  assert.ok(partiallyStaged.stderr.includes('AM ' + asset), partiallyStaged.stderr);
  assert.ok(partiallyStaged.stderr.includes('MM ' + teamsServer), partiallyStaged.stderr);
});
