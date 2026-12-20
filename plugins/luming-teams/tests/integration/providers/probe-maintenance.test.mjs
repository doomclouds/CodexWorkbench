import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';

const agent = fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url));
const errorAgent = fileURLToPath(new URL('probe-error-agent.mjs', import.meta.url));
const worker = fileURLToPath(new URL('probe-worker.mjs', import.meta.url));

function fixture(t, mode = 'normal', script = agent) {
  const directory = mkdtempSync(join(tmpdir(), 'luming-probe-maintenance-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const trace = join(directory, 'trace.ndjson');
  const { provider } = createTeamConfiguration(directory);
  const configuration = provider.create({
    kind: 'acp',
    name: 'ACP fixture',
    enabled: true,
    settings: {
      entryPath: process.execPath,
      args: [script, mode, trace],
      controlTimeoutMs: 5000,
      promptTimeoutMs: 5000,
    },
  });
  const store = createConfigurationStore(directory);

  function requests() {
    if (!existsSync(trace)) {
      return [];
    }

    return readFileSync(trace, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(JSON.parse)
      .map((message) => message.method)
      .filter(Boolean);
  }

  return { directory, provider, configuration, store, requests };
}

test('panels share discovery and manual refresh bypasses fresh automatic state', async (t) => {
  const { directory, provider, configuration, store, requests } = fixture(t, 'new-delay');
  const { id, revision } = configuration;
  const other = createTeamConfiguration(directory).provider;
  const [, , options] = await Promise.all([
    provider.maintain(id, revision),
    other.maintain(id, revision),
    other.discoverOptions(id, undefined, revision),
  ]);
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-small');
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
  const ready = store.providerState(configuration);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.models.length, 2);
  assert.ok(ready.refreshedAt);
  await provider.maintain(id, revision);
  assert.equal(requests().length, 3);

  await Promise.all([provider.testConnection(id, revision), other.testConnection(id, revision)]);
  assert.equal(requests().length, 4);
  await provider.discoverOptions(id, undefined, revision);
  assert.deepEqual(requests().slice(3), [
    'initialize',
    'initialize',
    'session/new',
    'session/close',
  ]);
});

test('automatic maintenance checks connection between model catalog refreshes', async (t) => {
  const { provider, configuration, store, requests } = fixture(t);
  const at = Date.now() - 31 * 60 * 1000;
  store.recordProbe(configuration, {
    at,
    status: 'ready',
    discovery: true,
    options: [{ id: 'model', currentValue: 'x', choices: [{ value: 'x', name: 'X' }] }],
  });
  await provider.maintain(configuration.id, configuration.revision);
  assert.deepEqual(requests(), ['initialize']);
  assert.equal(store.providerState(configuration).refreshedAt, at);
  assert.ok(store.providerState(configuration).checkedAt > at);
});

test('automatic maintenance skips removed, disabled and stale revisions', async (t) => {
  const { provider, configuration, store, requests } = fixture(t);
  const { id, revision } = configuration;
  const disabled = provider.update(id, revision, { enabled: false });
  await provider.maintain(id, revision);
  await provider.maintain(id, disabled.revision);
  await assert.rejects(provider.testConnection(id, revision), /revision conflict/);
  assert.equal(store.providerState(disabled), undefined);
  provider.remove(id, disabled.revision);
  await provider.maintain(id, disabled.revision);
  assert.deepEqual(requests(), []);
});

test('a saved missing entry records failure and does not repeat automatic discovery immediately', async (t) => {
  const { directory, provider, configuration, store, requests } = fixture(t);
  const missing = provider.update(configuration.id, configuration.revision, {
    settings: { ...configuration.settings, entryPath: join(directory, 'missing') },
  });
  await assert.rejects(provider.maintain(missing.id, missing.revision), /does not point to a file/);
  const state = store.providerState(missing);
  assert.equal(state.status, 'failed');
  assert.ok(state.attemptedAt);
  await provider.maintain(missing.id, missing.revision);
  assert.deepEqual(store.providerState(missing), state);
  await assert.rejects(
    provider.testConnection(missing.id, missing.revision),
    /does not point to a file/,
  );
  assert.deepEqual(requests(), []);
});

for (const { mode, value, error, status } of [
  {
    mode: 'normal',
    value: 'unknown',
    error: /Unavailable ACP configuration value/,
    status: 'ready',
  },
  { mode: 'option-rejected', error: /ACP request failed/, status: 'ready' },
  { mode: 'option-mismatch', error: /ACP did not apply/, status: 'ready' },
  { mode: 'option-error', error: /ACP request failed/, status: 'failed' },
  { mode: 'option-auth', error: /ACP authentication required/, status: 'auth' },
  { mode: 'option-duplicate', error: /Duplicate ACP configuration option ID/, status: 'failed' },
  { mode: 'option-ambiguous', error: /Ambiguous ACP configuration option/, status: 'failed' },
  { mode: 'option-missing-response', error: /Invalid ACP configuration options/, status: 'failed' },
  { mode: 'option-missing-selector', error: /Missing ACP configuration option/, status: 'failed' },
  { mode: 'option-invalid-current', error: /Invalid ACP configuration value/, status: 'failed' },
  { mode: 'option-invalid-choice', error: /Invalid ACP configuration choice/, status: 'failed' },
  { mode: 'option-invalid-choices', error: /Invalid ACP configuration choices/, status: 'failed' },
]) {
  test(
    'records the correct provider status after unsuccessful model selection (' + mode + ')',
    async (t) => {
      const { provider, configuration, store, requests } = fixture(t, mode);
      const { id, revision } = configuration;
      await provider.discoverOptions(id, undefined, revision);
      const before = store.providerState(configuration);
      await assert.rejects(provider.discoverOptions(id, value ?? 'model-large', revision), error);
      const after = store.providerState(configuration);
      assert.equal(after.status, status);
      assert.equal(after.refreshedAt, before.refreshedAt);
      assert.deepEqual(after.models, before.models);
      assert.equal(requests().includes('session/set_config_option'), value !== 'unknown');
      assert.equal(requests().includes('session/prompt'), false);
    },
  );
}

test('malformed options in session discovery do not establish availability', async (t) => {
  const { provider, configuration, store, requests } = fixture(t, 'invalid-options');
  const { id, revision } = configuration;
  await assert.rejects(
    provider.discoverOptions(id, 'model-large', revision),
    /Invalid ACP configuration options/,
  );
  assert.equal(store.providerState(configuration).status, 'failed');
  assert.deepEqual(requests(), ['initialize', 'session/new']);
});

for (const { code, status } of [
  { code: '-32000', status: 'auth' },
  { code: '-32603', status: 'failed' },
]) {
  test(
    'only the ACP authentication error code determines authentication status: ' + code,
    async (t) => {
      const { provider, configuration, store } = fixture(t, code, errorAgent);
      await assert.rejects(
        provider.discoverOptions(configuration.id),
        status === 'auth' ? /ACP authentication required/ : /ACP request failed/,
      );
      const state = store.providerState(configuration);
      assert.equal(state.status, status);
      assert.equal(JSON.stringify(state).includes('SECRET'), false);
    },
  );
}

test('a running probe in another process holds the revision lock while automatic calls skip', async (t) => {
  const { directory, provider, configuration, requests } = fixture(t);
  const { id, revision } = configuration;
  const phaseTrace = join(directory, 'trace.ndjson');
  writeFileSync(phaseTrace + '.initialize', '');
  const child = fork(worker, [directory, id, String(revision)], {
    stdio: 'inherit',
    env: { ...process.env, LUMING_ACP_FIXTURE_PHASE_TRACE: phaseTrace },
  });
  const exited = once(child, 'exit');
  try {
    const limit = Date.now() + 5000;
    while (!requests().includes('session/new')) {
      assert.ok(Date.now() < limit, 'The worker did not open a diagnostic session.');
      await delay(10);
    }

    await provider.maintain(id, revision);
    await assert.rejects(provider.discoverOptions(id), /diagnostic is already in progress/);
    writeFileSync(phaseTrace + '.open', '');
    assert.deepEqual(await exited, [0, null]);
    await provider.maintain(id, revision);
    assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
  } finally {
    writeFileSync(phaseTrace + '.open', '');
    if (child.exitCode === null) {
      child.kill();
      await exited;
    }
  }
});

test('an in-flight result cannot populate the changed configuration revision', async (t) => {
  const { provider, configuration, store, requests } = fixture(t, 'new-delay');
  const pending = provider.maintain(configuration.id, configuration.revision);
  const changed = provider.update(configuration.id, configuration.revision, { name: 'Updated' });
  await pending;
  assert.equal(store.providerState(changed), undefined);
  await provider.maintain(changed.id, changed.revision);
  assert.equal(store.providerState(changed).status, 'ready');
  assert.deepEqual(requests(), [
    'initialize',
    'session/new',
    'session/close',
    'initialize',
    'session/new',
    'session/close',
  ]);
});
