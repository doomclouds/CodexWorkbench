import assert from 'node:assert/strict';
import { cpSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function readRelease(source) {
  const manifest = readJson(join(source, 'plugin.json'));
  const workspace = readJson(join(source, 'package.json'));
  const root = resolve(source, '../..');
  const marketplace = readJson(join(root, '.agents', 'plugins', 'marketplace.json'));
  const entries = marketplace.plugins.filter(({ name }) => name === manifest.name);
  assert.equal(manifest.name, 'luming-teams');
  assert.equal(manifest.version, workspace.version);
  assert.equal(marketplace.name, 'codex-workbench');
  assert.equal(entries.length, 1, 'Expected a unique Teams entry in the repository marketplace');
  const [entry] = entries;
  assert.equal(entry.source.source, 'local');
  assert.equal(resolve(root, entry.source.path), source);
  assert.equal(entry.category, manifest.extensions['com.openai'].interface.category);
  assert.deepEqual(entry.policy, { installation: 'AVAILABLE', authentication: 'ON_INSTALL' });

  return { manifest, marketplace, entry };
}

export function copyPackage(source, destination) {
  for (const name of ['plugin.json', 'mcp.json', 'runtime', 'assets', 'skills']) {
    cpSync(join(source, name), join(destination, name), { recursive: true });
  }
}

function verifyPng(path, size) {
  const image = readFileSync(path);
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path);
  assert.equal(image.toString('ascii', 12, 16), 'IHDR', path);
  assert.equal(image.readUInt32BE(16), size, path);
  assert.equal(image.readUInt32BE(20), size, path);
}

export function verifyPackage(directory, manifest) {
  assert.deepEqual(readJson(join(directory, 'plugin.json')), manifest);
  const presentation = manifest.extensions['com.openai'].interface;
  assert.equal(presentation.logo, './assets/icon.png');
  assert.equal(presentation.composerIcon, './assets/icon.png');
  verifyPng(join(directory, 'assets/icon.png'), 256);
  verifyPng(join(directory, 'assets/icon64.png'), 64);

  const skill = join(directory, 'skills/luming-team');
  assert.match(readFileSync(join(skill, 'SKILL.md'), 'utf8'), /^name: luming-team$/mu);
  const skillMetadata = readFileSync(join(skill, 'agents/openai.yaml'), 'utf8');
  assert.match(skillMetadata, /^  icon_small: ['"]?\.\/assets\/icon64\.png['"]?$/mu);
  assert.match(skillMetadata, /^  icon_large: ['"]?\.\/assets\/icon\.png['"]?$/mu);
  verifyPng(join(skill, 'assets/icon64.png'), 64);
  verifyPng(join(skill, 'assets/icon.png'), 256);

  const launcher = readJson(join(directory, 'mcp.json')).mcpServers[manifest.name];
  assert.equal(launcher.type, 'stdio');
  assert.equal(launcher.command, 'node');
  assert.equal(launcher.cwd, '${PLUGIN_ROOT}');
  assert.deepEqual(launcher.args, ['${PLUGIN_ROOT}/runtime/server.mjs']);
  const runtime = readFileSync(join(directory, 'runtime/server.mjs'), 'utf8');
  const footer = runtime.lastIndexOf('/*\nLuming Teams - Third-party runtime notices');
  assert.ok(footer > 0, 'Packaged server must include the runtime license footer');
  const notices = runtime.slice(footer);
  assert.ok(notices.includes('Apache License'));
  assert.ok(notices.includes('Permission is hereby granted'));
  assert.ok(notices.trimEnd().endsWith('*/'));

  return launcher;
}
