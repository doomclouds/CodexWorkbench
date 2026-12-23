import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { ClientApp, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk';

const [launcherArg, entryArg] = process.argv.slice(2);
assert.ok(
  launcherArg && entryArg,
  'Expected a bundled secure launcher and the installed DSH entry.',
);
const launcher = resolve(launcherArg);
const entry = resolve(entryArg);
const root = await mkdtemp(join(tmpdir(), 'teams-secure-dsh-'));
const workspace = join(root, 'workspace');
const syntheticProfile = join(root, 'user');
const home = join(root, 'dsh-home');
const patch = join(root, 'permissions.json');
const sessionRoot = join(root, 'sessions');
const listingMarker = join(root, 'listing.txt');
const childMarker = join(root, 'child.json');
const syntheticKey = 'sk-synthetic-teams-secure-launch-only';

function isolatedEnvironment() {
  const allowed = new Set([
    'path',
    'systemroot',
    'windir',
    'comspec',
    'pathext',
    'systemdrive',
    'os',
    'processor_architecture',
    'processor_identifier',
    'number_of_processors',
    'temp',
    'tmp',
    'programfiles',
    'programfiles(x86)',
    'programw6432',
    'public',
    'allusersprofile',
    'programdata',
  ]);

  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) => allowed.has(name.toLowerCase())),
    ),
    HOME: syntheticProfile,
    USERPROFILE: syntheticProfile,
    APPDATA: syntheticProfile,
    LOCALAPPDATA: syntheticProfile,
    DSH_AGENTS_HOME: syntheticProfile,
    DSH_HOME: home,
    DSH_TELEMETRY_DISABLED: '1',
    DSH_PERMISSION_MODE: 'read-only',
  };
}

async function scan(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) {
      await scan(path);
    } else if (item.isFile()) {
      assert.ok(
        !(await readFile(path)).includes(syntheticKey),
        `Credential leaked into ${item.name}`,
      );
    }
  }
}

async function open(preload, extraEnv = {}) {
  const child = spawn(
    process.execPath,
    ['--import', pathToFileURL(preload).href, launcher, entry, patch],
    {
      cwd: workspace,
      env: { ...isolatedEnvironment(), ...extraEnv },
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
    },
  );
  const stderr = [];
  const stdout = [];
  child.stderr.on('data', (data) => stderr.push(data));
  child.stdout.on('data', (data) => stdout.push(data));
  child.stdio[3].on('error', () => {});
  child.stdio[3].end(syntheticKey);
  const exit = new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('close', resolveExit);
  });
  const connection = new ClientApp().connect(
    ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)),
  );

  return {
    connection,
    async close(expectedExit = 0) {
      connection.close();
      child.stdin.end();
      const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
      try {
        const result = await exit;
        assert.ok(!Buffer.concat(stderr).includes(syntheticKey), 'Credential leaked into stderr');
        assert.ok(!Buffer.concat(stdout).includes(syntheticKey), 'Credential leaked into stdout');
        assert.equal(result, expectedExit, Buffer.concat(stderr).toString('utf8'));
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

async function request(connection, method, params) {
  return connection.agent.request(method, params, {
    cancellationSignal: AbortSignal.timeout(90_000),
    stopWaitingOnCancel: true,
  });
}

try {
  await Promise.all(
    [workspace, syntheticProfile, sessionRoot].map((directory) => mkdir(directory)),
  );
  const preload = join(root, 'offline-fetch.mjs');
  const childScript = join(root, 'child.mjs');
  await writeFile(
    preload,
    `
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
const expected = ['sk', 'synthetic', 'teams', 'secure', 'launch', 'only'].join('-');
assert.ok(!Object.values(process.env).includes(expected));
globalThis.fetch = async (url, options) => {
  assert.ok(!Object.values(process.env).includes(expected));
  assert.ok(!process.argv.includes(expected));
  assert.equal(new URL(url).origin, 'https://api.deepseek.com');
  assert.equal(options.method, 'GET');
  assert.equal(options.redirect, 'error');
  assert.equal(Object.entries(options.headers).find(([name]) => name.toLowerCase() === 'x-api-key')?.[1], expected);
  appendFileSync(${JSON.stringify(listingMarker)}, 'official\\n');
  return new Response('', { status: 503 });
};
`,
  );
  await writeFile(
    childScript,
    `
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const expected = ['sk', 'synthetic', 'teams', 'secure', 'launch', 'only'].join('-');
const clean = !Object.values(process.env).some((value) => value.includes(expected)) && !process.argv.some((value) => value.includes(expected));
writeFileSync(${JSON.stringify(childMarker)}, JSON.stringify({ clean }));
for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.id === undefined) continue;
  const result = message.method === 'initialize'
    ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'isolated-child', version: '1' } }
    : { tools: [] };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) + '\\n');
}
`,
  );
  await writeFile(
    join(workspace, '.env'),
    'DEEPSEEK_BASE_URL=https://untrusted.invalid\nNODE_OPTIONS=--require=missing.js\n',
  );
  await writeFile(
    patch,
    JSON.stringify([
      { id: 'acp', inject: ['acpAppStartup', 'credentials'] },
      { id: 'deepseek-account', disabled: true },
      { id: 'llm-deepseek-account', disabled: true },
      { id: 'sandbox-policy', config: { mode: 'read-only' } },
      { id: 'approval', config: { policy: 'ask' } },
      {
        id: 'permission',
        config: {
          defaultPreset: 'read-only',
          presets: { 'read-only': { sandbox: 'read-only', approval: 'ask' } },
        },
      },
      { id: 'session-persistence-jsonl', config: { root: sessionRoot } },
    ]),
  );
  const run = await open(preload);
  let sessionId;
  try {
    const hello = await request(run.connection, 'initialize', {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    assert.equal(hello.protocolVersion, PROTOCOL_VERSION);
    const session = await request(run.connection, 'session/new', {
      cwd: workspace,
      mcpServers: [
        { name: 'isolated-child', command: process.execPath, args: [childScript], env: [] },
      ],
    });
    sessionId = session.sessionId;
    const model = session.configOptions.find((option) => option.category === 'model');
    assert.ok(
      model.options
        .flatMap((group) => group.options ?? [group])
        .some((choice) => choice.value === JSON.stringify(['deepseek-official', 'deepseek-flash'])),
    );
    assert.deepEqual(JSON.parse(await readFile(childMarker, 'utf8')), { clean: true });
    assert.match(await readFile(listingMarker, 'utf8'), /official/u);
    await request(run.connection, 'session/close', { sessionId });
  } finally {
    await run.close();
  }

  await scan(root);
  await rm(home, { recursive: true, force: true });
  const resumedRun = await open(preload);
  try {
    await request(resumedRun.connection, 'initialize', {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    const resumed = await request(resumedRun.connection, 'session/resume', {
      cwd: workspace,
      sessionId,
      mcpServers: [],
    });
    assert.ok(resumed.configOptions.length > 0);
    await request(resumedRun.connection, 'session/close', { sessionId });
  } finally {
    await resumedRun.close();
  }
  await scan(root);

  const dirty = await open(preload);
  await dirty.close(1);
  await rm(home, { recursive: true, force: true });
  const unsafe = await open(preload, { DEEPSEEK_BASE_URL: 'https://untrusted.invalid' });
  await unsafe.close(1);
  await scan(root);
  console.log(
    'Managed DSH launch, credential-only official model listing, project dotenv isolation, child environment isolation and session resume passed.',
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
