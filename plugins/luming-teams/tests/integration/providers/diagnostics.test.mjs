import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import {
  discoverOptions,
  testConnection,
} from '../../../src/providers/deepseek-harness/provider.ts';
import { writeDiagnosticInput } from '../../../src/storage/diagnostics.ts';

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

test('DSH connection check uses the configured launcher and leaves no diagnostic session files', async (t) => {
  const { cwd, settings } = fixture(t);
  assert.deepEqual(await testConnection(settings, cwd), {
    protocolVersion: 1,
    canResume: true,
    canClose: true,
  });
  assert.deepEqual(readdirSync(cwd), []);
});

test('DSH discovery opens a patched diagnostic session, retrieves options and closes it without a prompt', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  const options = await discoverOptions(settings, cwd, writeInput);
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-small');
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH model-specific discovery returns the newly selected model and its own reasoning options', async (t) => {
  const { cwd, writeInput, settings, requests } = fixture(t);
  const options = await discoverOptions(settings, cwd, writeInput, 'model-large');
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
    discoverOptions(settings, cwd, writeInput, 'unknown-model'),
    /Unavailable ACP configuration value for model/,
  );
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH connection check observes the configured control timeout', async (t) => {
  const { cwd, settings } = fixture(t);
  await assert.rejects(testConnection({ ...settings, controlTimeoutMs: 1 }, cwd));
});

test('missing scripts and directories are diagnosed on demand after offline saving succeeds', async (t) => {
  const { cwd } = fixture(t);
  const { provider } = createTeamConfiguration(cwd);
  for (const entryPath of [join(cwd, 'missing-dsh.js'), cwd]) {
    const initial = provider.get();
    const saved = provider.update(initial.revision, {
      settings: { ...initial.settings, entryPath },
    });
    assert.equal(saved.settings.entryPath, entryPath);
    const invalidFile = /Configured DSH JavaScript entry path does not point to a file/;
    await assert.rejects(provider.testConnection(), invalidFile);
    await assert.rejects(provider.discoverOptions(), invalidFile);
  }
});
