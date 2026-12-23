import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import {
  createDeepSeekProvider,
  discoverOptions,
  testConnection,
} from '../../../src/providers/deepseek-harness/provider.ts';
import { writeDiagnosticInput } from '../../../src/storage/diagnostics.ts';
import { createPermissionPatch } from '../../../src/storage/sessions/permission-patch.ts';
import { memberInput } from '../../support/member.mjs';

const providerId = 'deepseek-harness';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-diagnostic-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const settings = {
    entryPath: fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url)),
    controlTimeoutMs: 5000,
    promptTimeoutMs: 5000,
  };
  const root = join(cwd, 'sessions');

  function requests() {
    return readFileSync(join(root, 'trace.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
      .map((message) => message.method)
      .filter(Boolean);
  }

  return { cwd, writeInput: (contents) => writeDiagnosticInput(cwd, contents), settings, requests };
}

function managedFixture(t) {
  const base = fixture(t);
  const sessions = join(base.cwd, 'sessions');
  mkdirSync(sessions);
  const phase = (name) => join(sessions, 'trace.ndjson.' + name);
  const release = (name) => writeFileSync(phase(name), '');

  async function slowInitialize(run) {
    rmSync(phase('initialize'), { force: true });
    const timer = setTimeout(() => release('initialize'), 750);
    try {
      return await run();
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ...base,
    settings: { ...base.settings, controlTimeoutMs: 500 },
    managed: {
      launcher: fileURLToPath(new URL('../../fixtures/managed-dsh-agent.mjs', import.meta.url)),
      sessions,
      async authorize() {
        return { script: base.settings.entryPath, sendCredential: () => 'synthetic' };
      },
    },
    release,
    slowInitialize,
  };
}

test('managed DSH allows slow initialization on connection checks, discovery and member sessions', async (t) => {
  const { cwd, settings, writeInput, managed, release, slowInitialize, requests } =
    managedFixture(t);
  const timeouts = t.mock.method(AbortSignal, 'timeout');
  release('open');

  assert.equal(
    (
      await slowInitialize(() =>
        testConnection(settings, cwd, providerId, createPermissionPatch, managed),
      )
    ).protocolVersion,
    1,
  );
  const options = await slowInitialize(() =>
    discoverOptions(settings, cwd, writeInput, providerId, 'model-large', managed),
  );
  assert.equal(options.find((option) => option.id === 'model').currentValue, 'model-large');

  const provider = createDeepSeekProvider(
    settings,
    providerId,
    'read-only',
    createPermissionPatch,
    undefined,
    managed,
  );
  const session = await slowInitialize(() => provider.open(cwd));
  try {
    await session.setOption('model', 'model-large');
  } finally {
    await session.close();
  }

  assert.deepEqual(requests(), [
    'initialize',
    'initialize',
    'session/new',
    'session/set_config_option',
    'session/close',
    'initialize',
    'session/new',
    'session/set_config_option',
    'session/close',
  ]);
  assert.deepEqual(
    timeouts.mock.calls.map((call) => call.arguments[0]),
    [60000, 60000, 500, 500, 500, 60000, 500, 500, 500],
  );
});

test('managed DSH preserves an explicit longer initialize timeout', async (t) => {
  const { cwd, settings, managed, release, requests } = managedFixture(t);
  const timeouts = t.mock.method(AbortSignal, 'timeout');
  release('initialize');
  await testConnection(
    { ...settings, controlTimeoutMs: 90000 },
    cwd,
    providerId,
    createPermissionPatch,
    managed,
  );
  assert.deepEqual(requests(), ['initialize']);
  assert.deepEqual(
    timeouts.mock.calls.map((call) => call.arguments[0]),
    [90000],
  );
});

test('managed DSH stops at its initialize deadline without retry or session creation', async (t) => {
  const { cwd, settings, managed, requests } = managedFixture(t);
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, 'timeout', (ms) => timeout(Math.min(ms, 1000)));

  await assert.rejects(testConnection(settings, cwd, providerId, createPermissionPatch, managed), {
    code: 'provider_control_timeout',
    timeoutMs: 60000,
  });
  assert.deepEqual(requests(), ['initialize', '$/cancel_request']);
});

test('managed DSH still stops a slow session open at the configured control deadline', async (t) => {
  const { cwd, settings, managed, release, requests } = managedFixture(t);
  release('initialize');
  const provider = createDeepSeekProvider(
    settings,
    providerId,
    'read-only',
    createPermissionPatch,
    undefined,
    managed,
  );
  await assert.rejects(provider.open(cwd), {
    code: 'provider_control_timeout',
    timeoutMs: 500,
  });
  assert.deepEqual(requests(), ['initialize', 'session/new', '$/cancel_request']);
});

test('DSH disables sign-in at startup and excludes stale account choices even from custom launchers', async (t) => {
  const { cwd, settings, writeInput } = fixture(t);
  const old = JSON.stringify(['deepseek-account', 'deepseek-flash']);
  const api = JSON.stringify(['deepseek-official', 'deepseek-flash']);
  const entry = join(cwd, 'obsolete.mjs');
  writeFileSync(
    entry,
    readFileSync(settings.entryPath, 'utf8')
      .replaceAll("'model-small'", JSON.stringify(old))
      .replaceAll("'model-large'", JSON.stringify(api)),
  );
  const custom = { ...settings, entryPath: entry };
  function verifyPatch(contents) {
    const patch = JSON.parse(contents);
    for (const id of ['deepseek-account', 'llm-deepseek-account']) {
      assert.equal(patch.find((row) => row.id === id)?.disabled, true);
    }
    assert.deepEqual(patch.find((row) => row.id === 'acp').inject, [
      'acpAppStartup',
      'credentials',
    ]);
  }
  await testConnection(custom, cwd, providerId, (contents) => {
    verifyPatch(contents);
    return createPermissionPatch(contents);
  });
  const options = await discoverOptions(
    custom,
    cwd,
    (contents) => {
      verifyPatch(contents);
      return writeInput(contents);
    },
    providerId,
  );
  assert.equal(options.find((item) => item.id === 'model').currentValue, '');
  assert.deepEqual(
    options.find((item) => item.id === 'model').choices.map((choice) => choice.value),
    [api],
  );
  assert.ok(!options.some((item) => item.id === 'reasoning_effort'));
  await assert.rejects(
    discoverOptions(custom, cwd, writeInput, providerId, old),
    /channel disabled/,
  );
  const provider = createDeepSeekProvider(custom, providerId, 'read-only', (contents) => {
    verifyPatch(contents);
    return createPermissionPatch(contents);
  });
  const session = await provider.open(cwd);
  try {
    await assert.rejects(session.setOption('model', old), /channel disabled/);
    await assert.rejects(session.prompt('blocked'), /channel disabled/);
    await session.setOption('model', api);
    assert.equal(session.options.find((item) => item.id === 'model').currentValue, api);
    assert.deepEqual(
      session.options.find((item) => item.id === 'model').choices.map((choice) => choice.value),
      [api],
    );
  } finally {
    await session.close();
  }
  const resumeProvider = createDeepSeekProvider(custom, providerId, 'read-only', (contents) => {
    const patch = JSON.parse(contents);
    assert.equal(patch.find((row) => row.id === 'deepseek-account')?.disabled, true);
    assert.ok(!patch.some((row) => row.id === 'llm-deepseek-account'));
    return createPermissionPatch(contents);
  });
  const resumed = await resumeProvider.open(cwd, session.id);
  try {
    assert.equal(resumed.id, session.id);
    await assert.rejects(resumed.prompt('blocked'), /channel disabled/);
    await resumed.setOption('model', api);
    assert.equal(resumed.options.find((item) => item.id === 'model').currentValue, api);
  } finally {
    await resumed.close();
  }
});

test('DSH connection check uses the configured launcher and leaves no diagnostic session files', async (t) => {
  const { cwd, settings } = fixture(t);
  const checkedPatch = (contents) => {
    assert.deepEqual(JSON.parse(contents).find((row) => row.id === 'acp')?.inject, [
      'acpAppStartup',
      'credentials',
    ]);
    const mode = JSON.parse(contents).find((row) => row.id === 'sandbox-policy').config.mode;
    assert.equal(mode, 'read-only');
    return createPermissionPatch(contents);
  };
  assert.deepEqual(
    await testConnection(
      { ...settings, permissionMode: 'workspace-write' },
      cwd,
      providerId,
      checkedPatch,
    ),
    { protocolVersion: 1, canResume: true, canClose: true },
  );
  assert.deepEqual(readdirSync(cwd), []);
});

test('DSH discovery opens a patched diagnostic session, retrieves options and closes it without a prompt', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  const checkedPatch = (contents) => {
    const mode = JSON.parse(contents).find((row) => row.id === 'sandbox-policy').config.mode;
    assert.equal(mode, 'read-only');
    return writeInput(contents);
  };
  const options = await discoverOptions(
    { ...settings, permissionMode: 'workspace-write' },
    cwd,
    checkedPatch,
    providerId,
  );
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-small');
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH waits for stored credentials before the first discovery and member model selection', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  process.env.LUMING_ACP_FIXTURE_CREDENTIALS = 'delayed';
  t.after(() => {
    delete process.env.LUMING_ACP_FIXTURE_CREDENTIALS;
  });
  const options = await discoverOptions(settings, cwd, writeInput, providerId);
  assert.deepEqual(
    options.find((item) => item.id === 'model').choices.map((item) => item.value),
    ['model-small', 'model-large'],
  );
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
  const provider = createDeepSeekProvider(settings, providerId, 'read-only', createPermissionPatch);
  const session = await provider.open(cwd);
  try {
    await session.setOption('model', 'model-large');
    assert.equal(session.options.find((item) => item.id === 'model').currentValue, 'model-large');
  } finally {
    await session.close();
  }
});

test('DSH model-specific discovery returns the newly selected model and its own reasoning options', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  const options = await discoverOptions(settings, cwd, writeInput, providerId, 'model-large');
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-large');
  assert.deepEqual(
    options.find((item) => item.id === 'reasoning_effort'),
    {
      id: 'reasoning_effort',
      currentValue: '',
      choices: [
        { value: '', name: 'Provider default' },
        { value: 'max', name: 'Max' },
      ],
    },
  );
  assert.deepEqual(requests(), [
    'initialize',
    'session/new',
    'session/set_config_option',
    'session/close',
  ]);
});

test('DSH diagnostic selection failure closes the session without retrying or prompting', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  await assert.rejects(
    discoverOptions(settings, cwd, writeInput, providerId, 'unknown-model'),
    /Unavailable ACP configuration value for model/,
  );
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH connection check observes the configured control timeout', async (t) => {
  const { cwd, settings } = fixture(t);
  await assert.rejects(
    testConnection({ ...settings, controlTimeoutMs: 1 }, cwd, providerId, createPermissionPatch),
    {
      code: 'provider_control_timeout',
      timeoutMs: 1,
    },
  );
});

test('an unavailable display-name cache does not prevent discovery or ordinary configuration', async (t) => {
  const { cwd, settings } = fixture(t);
  const { members, provider } = createTeamConfiguration(cwd);
  const initial = provider.get(providerId);
  provider.update(initial.id, initial.revision, { settings });
  mkdirSync(join(cwd, 'model-names.sqlite'));
  const options = await provider.discoverOptions(providerId);
  assert.equal(options.find((item) => item.id === 'model').choices[0].name, 'Small');
  const member = members.create(memberInput());
  const catalog = members.catalog({});
  assert.equal(catalog.members[0].id, member.id);
  assert.equal(catalog.members[0].modelId, 'model-small');
  assert.equal(catalog.members[0].modelName, undefined);
});

test('missing scripts and directories are diagnosed on demand after offline saving succeeds', async (t) => {
  const { cwd } = fixture(t);
  const { provider } = createTeamConfiguration(cwd);
  for (const entryPath of [join(cwd, 'missing-dsh.js'), cwd]) {
    const initial = provider.get(providerId);
    const saved = provider.update(initial.id, initial.revision, {
      settings: { ...initial.settings, entryPath },
    });
    assert.equal(saved.settings.entryPath, entryPath);
    const invalidFile = /Configured provider entry path does not point to a file/;
    await assert.rejects(provider.testConnection(providerId), invalidFile);
    await assert.rejects(provider.discoverOptions(providerId), invalidFile);
  }
});

test('local ACP checks route to the selected executable without DSH arguments or model calls', async (t) => {
  const { cwd, settings } = fixture(t);
  const { provider } = createTeamConfiguration(cwd);
  const trace = join(cwd, 'local trace.ndjson');
  const local = provider.create({
    kind: 'acp',
    name: 'Local ACP',
    enabled: true,
    settings: {
      ...settings,
      entryPath: process.execPath,
      args: [settings.entryPath, 'normal', trace],
    },
  });
  const requests = () =>
    readFileSync(trace, 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
      .filter((message) => message.method);
  assert.equal((await provider.testConnection(local.id)).protocolVersion, 1);
  assert.deepEqual(
    requests().map(({ method }) => method),
    ['initialize'],
  );

  const options = await provider.discoverOptions(local.id, 'model-large');
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-large');
  assert.deepEqual(
    requests().map(({ method }) => method),
    ['initialize', 'initialize', 'session/new', 'session/set_config_option', 'session/close'],
  );
  await assert.rejects(
    provider.discoverOptions(local.id, 'unknown'),
    /Unavailable ACP configuration value/,
  );
  assert.deepEqual(
    requests()
      .slice(-3)
      .map(({ method }) => method),
    ['initialize', 'session/new', 'session/close'],
  );

  const unsupported = provider.create({
    kind: 'acp',
    name: 'No resume capability',
    enabled: true,
    settings: { ...local.settings, args: [settings.entryPath, 'no-resume'] },
  });
  await assert.rejects(provider.testConnection(unsupported.id), /require ACP resume and close/);
  await assert.rejects(provider.discoverOptions(unsupported.id), /require ACP resume and close/);
});
