import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const entryModule = new URL('../../../src/providers/deepseek-harness/entry.ts', import.meta.url)
  .href;
const npmCli = (directory) => join(directory, 'node_modules', 'npm', 'bin', 'npm-cli.js');

function write(path, contents = '') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);

  return path;
}

function installDsh(prefix) {
  return write(join(prefix, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'));
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'luming-dsh-entry-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, 'workspace');
  const appData = join(root, 'App Data');
  const customPrefix = join(root, 'custom global prefix');
  installDsh(workspace);
  write(join(workspace, 'package.json'), '{}');
  write(join(workspace, '.npmrc'), 'prefix=' + workspace.replaceAll('\\', '/'));
  write(npmCli(workspace), `console.log(${JSON.stringify(workspace)})`);
  write(join(workspace, 'npm.cmd'), '@exit /b 1');
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^npm_config_/iu.test(key)),
  );
  const userconfig = write(
    join(root, 'user.npmrc'),
    'prefix=' + customPrefix.replaceAll('\\', '/'),
  );
  const globalconfig = write(join(root, 'global.npmrc'));

  function run(node, args, overrides) {
    const output = execFileSync(node, args, {
      cwd: workspace,
      encoding: 'utf8',
      env: {
        ...environment,
        APPDATA: appData,
        PATH: `${workspace};.;${process.env.PATH}`,
        npm_config_userconfig: userconfig,
        npm_config_globalconfig: globalconfig,
        npm_config_cache: join(root, 'npm-cache'),
        npm_config_update_notifier: 'false',
        ...overrides,
      },
    });

    return JSON.parse(output);
  }

  function discover(node, overrides = {}) {
    return run(
      node,
      [
        '--input-type=module',
        '--eval',
        `import { findWindowsDshEntry } from ${JSON.stringify(entryModule)}; console.log(JSON.stringify(await findWindowsDshEntry() ?? null));`,
      ],
      overrides,
    );
  }

  return { root, appData, customPrefix, discover, run };
}

test(
  'Windows discovers the npm global prefix without executing workspace npm or dsh',
  {
    skip: process.platform !== 'win32',
  },
  (t) => {
    const { root, appData, customPrefix, discover, run } = fixture(t);
    const runtime = join(root, 'node installation');
    const node = join(runtime, 'node.exe');
    mkdirSync(runtime);
    copyFileSync(process.execPath, node);
    const npm = write(
      npmCli(runtime),
      `
    const { dirname } = require('node:path');
    if (process.cwd() !== dirname(process.execPath)) process.exit(1);
    if (!process.argv.includes('--global')) process.exit(1);
    console.log(process.env.LUMING_TEST_NPM_PREFIX);
  `,
    );
    const customEntry = installDsh(customPrefix);
    const appDataEntry = installDsh(join(appData, 'npm'));
    const nodeEntry = installDsh(runtime);

    assert.equal(discover(node, { LUMING_TEST_NPM_PREFIX: customPrefix }), customEntry);
    assert.equal(discover(node, { LUMING_TEST_NPM_PREFIX: join(root, 'missing') }), appDataEntry);
    assert.equal(discover(node, { LUMING_TEST_NPM_PREFIX: 'relative' }), appDataEntry);
    assert.equal(
      discover(node, { LUMING_TEST_NPM_PREFIX: customPrefix + '\nother' }),
      appDataEntry,
    );

    rmSync(appDataEntry);
    assert.equal(discover(node, { LUMING_TEST_NPM_PREFIX: 'relative' }), nodeEntry);
    rmSync(npm);
    assert.equal(discover(node), nodeEntry);
    rmSync(nodeEntry);
    assert.equal(discover(node), null);
    const probe = [fileURLToPath(new URL('./dsh-launch.mjs', import.meta.url))];
    const missing = '未找到 DeepSeek Harness，请检查安装或手动指定启动入口。';
    assert.deepEqual(run(node, probe), [missing, missing]);
    const agent = new URL('../../fixtures/acp-agent.mjs', import.meta.url);
    write(appDataEntry, `import(${JSON.stringify(agent.href)});`);
    assert.deepEqual(run(node, probe), [1, 'model-large']);
  },
);

test(
  'Windows honors a custom global prefix configured in real npm user config',
  {
    skip: process.platform !== 'win32' || !existsSync(npmCli(dirname(process.execPath))),
  },
  (t) => {
    const { customPrefix, discover } = fixture(t);
    const entry = installDsh(customPrefix);
    assert.equal(discover(process.execPath), entry);
  },
);
