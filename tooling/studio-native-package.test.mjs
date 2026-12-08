import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { studioMcpOptions } from './studio-native-manifest.mjs';
import { nativeName, prepareNativeRuntime, verifyNativeRuntime } from './studio-native-package.mjs';

async function testPackage(run) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'studio native 入口-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function binaryFixture(platform) {
  const arm = platform.endsWith('arm64');
  if (platform.startsWith('darwin')) {
    const mach = Buffer.alloc(32);
    mach.writeUInt32LE(0xfeedfacf);
    mach.writeUInt32LE(arm ? 0x0100000c : 0x01000007, 4);
    mach.writeUInt32LE(2, 12);

    return mach;
  }

  const pe = Buffer.alloc(128);
  pe.writeUInt16LE(0x5a4d);
  pe.writeUInt32LE(64, 0x3c);
  pe.writeUInt32LE(0x4550, 64);
  pe.writeUInt16LE(arm ? 0xaa64 : 0x8664, 68);
  pe.writeUInt16LE(0x20b, 88);

  return pe;
}

test('starts Studio II using the installed MCP manifest', async () => {
  await testPackage(async (root) => {
    const entry = {
      type: 'stdio',
      command: 'node',
      args: ['${PLUGIN_ROOT}/runtime/server.mjs', 'argument with space'],
      cwd: '${PLUGIN_ROOT}',
    };

    await writeFile(
      join(root, 'mcp.json'),
      JSON.stringify({ mcpServers: { 'luming-studio-ii': entry } }),
    );
    const data = join(root, 'isolated data');
    assert.deepEqual(studioMcpOptions(root, data), {
      command: 'node',
      args: [root + '/runtime/server.mjs', 'argument with space', '--data-root', data],
      cwd: root,
      stderr: 'inherit',
    });
  });
});

test('recomputes deterministic digests and refuses a tampered native executable', async () => {
  await testPackage(async (root) => {
    const runtime = join(root, 'runtime');
    const platform = process.platform + '-' + process.arch;
    const names = ['win32-x64', 'darwin-arm64', 'darwin-x64', 'win32-arm64'];
    const platforms = await Promise.all(
      names.map(async (name) => {
        const file = join(root, name);
        await writeFile(file, binaryFixture(name));

        return [name, file];
      }),
    );

    const expected = await prepareNativeRuntime(runtime, platforms);
    assert.deepEqual(await verifyNativeRuntime(runtime, true), expected);
    const launcher = join(runtime, 'server.mjs');
    const original = await readFile(launcher, 'utf8');
    await prepareNativeRuntime(runtime, platforms.toReversed());
    assert.equal(await readFile(launcher, 'utf8'), original);
    const win = join(root, 'win32-x64');
    await writeFile(win, binaryFixture('win32-arm64'));
    await prepareNativeRuntime(runtime, [['win32-x64', win]]);
    await assert.rejects(() => verifyNativeRuntime(runtime, true), /match win32-x64/u);
    await writeFile(win, binaryFixture('win32-x64'));
    await prepareNativeRuntime(runtime, [['win32-x64', win]]);

    const mac = join(root, 'darwin-x64');
    await writeFile(mac, binaryFixture('darwin-arm64'));
    await prepareNativeRuntime(runtime, [['darwin-x64', mac]]);
    await assert.rejects(() => verifyNativeRuntime(runtime, true), /match darwin-x64/u);
    await writeFile(mac, binaryFixture('darwin-x64'));
    await prepareNativeRuntime(runtime, [['darwin-x64', mac]]);

    const packaged = join(runtime, 'native', platform, nativeName(platform));
    if (!Object.hasOwn(expected, platform)) {
      return;
    }

    await writeFile(packaged, 'Unexpected content');
    await assert.rejects(() => verifyNativeRuntime(runtime), /does not match/u);
    const result = spawnSync(process.execPath, [launcher], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /does not match its package digest/u);
  });
});

test(
  'the Darwin launcher replaces Node and keeps the protocol streams and argv',
  {
    skip: process.platform !== 'darwin',
  },
  async () => {
    await testPackage(async (root) => {
      const runtime = join(root, 'runtime');
      const platform = process.platform + '-' + process.arch;
      const source = join(root, 'native-fixture');
      const code = [
        '#!/bin/sh',
        'IFS= read -r payload',
        'printf "%s\\n%s\\n%s\\n%s\\n" "$payload" "$1" "$LUMING_STUDIO_II_RUNTIME_DIR" "$LUMING_STUDIO_II_NODE"',
        'printf "%s\\n" "$$"',
        'printf "%s" "native stderr" >&2',
        'exit 23',
        '',
      ].join('\n');

      await writeFile(source, code);
      await prepareNativeRuntime(runtime, [[platform, source]]);
      await assert.rejects(() => verifyNativeRuntime(runtime, true), /every supported/u);
      const result = spawnSync(
        process.execPath,
        [join(runtime, 'server.mjs'), 'one argument with space'],
        { encoding: 'utf8', input: 'protocol message\n' },
      );

      assert.equal(result.status, 23, result.stderr);
      assert.equal(result.stderr, 'native stderr');
      assert.deepEqual(result.stdout.trimEnd().split('\n'), [
        'protocol message',
        'one argument with space',
        runtime + '/',
        process.execPath,
        String(result.pid),
      ]);
    });
  },
);
