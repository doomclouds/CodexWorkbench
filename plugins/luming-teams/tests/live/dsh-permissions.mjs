import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createDeepSeekProvider,
  discoverOptions,
} from '../../src/providers/deepseek-harness/provider.ts';
import { withDiagnosticDirectory, writeDiagnosticInput } from '../../src/storage/diagnostics.ts';
import { createPermissionPatch } from '../../src/storage/sessions/permission-patch.ts';

const root = mkdtempSync(join(tmpdir(), 'teams-isolated-dsh-'));
const workspace = join(root, 'workspace');
const dshHome = join(root, 'dsh');
const syntheticProfile = join(root, 'profile');
const logs = join(root, 'logs');

function isolateEnvironment() {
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

  for (const name of Object.keys(process.env)) {
    if (!allowed.has(name.toLowerCase())) {
      delete process.env[name];
    }
  }
  process.env.DSH_HOME = dshHome;
  process.env.HOME = syntheticProfile;
  process.env.USERPROFILE = syntheticProfile;
  process.env.APPDATA = syntheticProfile;
  process.env.LOCALAPPDATA = syntheticProfile;
  process.env.DSH_TELEMETRY_DISABLED = '1';
}

function readPermissions(directory) {
  const results = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      results.push(...readPermissions(path));
    } else if (entry.isFile() && path.endsWith('.jsonl')) {
      const events = readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse);
      const selected = events.filter((event) =>
        ['permission/preset', 'sandbox/mode', 'approval/policy'].includes(event.type),
      );

      if (selected.length) {
        results.push(selected.map(({ type, data }) => ({ type, data })));
      }
    }
  }
  return results;
}

try {
  [workspace, dshHome, syntheticProfile, logs].forEach((directory) => mkdirSync(directory));
  isolateEnvironment();

  writeFileSync(
    join(dshHome, 'cordis.patch.yml'),
    JSON.stringify([
      { id: 'sandbox-policy', config: { mode: 'danger-full-access' } },
      { id: 'approval', config: { policy: 'never' } },
      {
        id: 'permission',
        config: {
          defaultPreset: 'danger-full-access',
          presets: {
            'danger-full-access': { sandbox: 'danger-full-access', approval: 'never' },
          },
        },
      },
    ]),
  );

  const settings = {
    entryPath: process.argv[2] ?? null,
    controlTimeoutMs: 30_000,
    promptTimeoutMs: 30_000,
  };
  async function models() {
    return withDiagnosticDirectory(async (cwd) => {
      const options = await discoverOptions(
        settings,
        cwd,
        (data) => writeDiagnosticInput(cwd, data),
        'deepseek-harness',
      );

      return options.find((option) => option.id === 'model');
    });
  }
  const synthetic = 'offline-discovery-only';
  process.env.DEEPSEEK_API_KEY = synthetic;
  const ready = await models();
  delete process.env.DEEPSEEK_API_KEY;
  writeFileSync(
    join(dshHome, '.credentials.yaml'),
    JSON.stringify({
      version: 1,
      refs: { DEEPSEEK_API_KEY: synthetic },
    }),
  );
  const cold = await models();
  console.log(
    'DSH model counts (environment / stored):',
    ready.choices.length,
    cold.choices.length,
  );
  const other = ready.choices.find((choice) => choice.value !== ready.currentValue);
  assert.ok(other, 'Expected a non-default DeepSeek model');
  assert.deepEqual(cold.choices, ready.choices);
  const makePatch = (contents) =>
    createPermissionPatch(
      JSON.stringify([
        ...JSON.parse(contents),
        { id: 'session-persistence-jsonl', config: { root: logs, compression: 'none' } },
      ]),
    );
  const expectedModes = ['read-only', 'workspace-write'];
  const sessionIds = [];
  for (const mode of expectedModes) {
    const provider = createDeepSeekProvider(settings, 'deepseek-harness', mode, makePatch);
    const first = await provider.open(workspace);
    try {
      await first.setOption('model', other.value);
      assert.equal(first.options.find((option) => option.id === 'model').currentValue, other.value);
      sessionIds.push(first.id);
    } finally {
      await first.close();
    }
    const resumed = await provider.open(workspace, first.id);
    try {
      assert.equal(resumed.id, first.id);
      await resumed.setOption('model', other.value);
      assert.equal(
        resumed.options.find((option) => option.id === 'model').currentValue,
        other.value,
      );
    } finally {
      await resumed.close();
    }
  }
  assert.notEqual(sessionIds[0], sessionIds[1]);

  const writable = createDeepSeekProvider(
    settings,
    'deepseek-harness',
    'workspace-write',
    makePatch,
  );
  const previous = await writable.open(workspace, sessionIds[0]);
  await previous.close();

  const actual = readPermissions(logs);
  assert.equal(actual.length, expectedModes.length);
  for (const mode of expectedModes) {
    const events = actual.find((items) => items.some((event) => event.data.preset === mode));
    assert.deepEqual(events, [
      { type: 'permission/preset', data: { preset: mode } },
      { type: 'sandbox/mode', data: { mode } },
      { type: 'approval/policy', data: { policy: 'ask' } },
    ]);
    console.log(`${mode}: ACP new/resume and persisted sandbox and approval verified`);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
