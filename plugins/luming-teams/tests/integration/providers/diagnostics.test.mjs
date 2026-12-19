import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  discoverOptions,
  testConnection,
} from '../../../src/providers/deepseek-harness/provider.ts';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'luming-diagnostic-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const settings = {
    entryPath: fileURLToPath(new URL('../../fixtures/acp-agent.mjs', import.meta.url)),
    controlTimeoutMs: 5000,
    promptTimeoutMs: 5000,
  };
  const patchPath = join(cwd, 'patch.json');
  const root = join(cwd, 'sessions');
  writeFileSync(patchPath, JSON.stringify([{ id: 'session-persistence-jsonl', config: { root } }]));

  function requests() {
    return readFileSync(join(root, 'trace.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
      .map((message) => message.method)
      .filter(Boolean);
  }

  return { cwd, patchPath, settings, requests };
}

test('DSH connection check uses the configured launcher and leaves no diagnostic session files', async (t) => {
  const { cwd, patchPath, settings } = fixture(t);
  assert.deepEqual(await testConnection(settings, cwd), {
    protocolVersion: 1,
    canResume: true,
    canClose: true,
  });
  assert.deepEqual(
    readdirSync(cwd).map((name) => join(cwd, name)),
    [patchPath],
  );
});

test('DSH discovery opens a patched diagnostic session, retrieves options and closes it without a prompt', async (t) => {
  const { cwd, patchPath, settings, requests } = fixture(t);
  const options = await discoverOptions(settings, cwd, patchPath);
  assert.equal(options.find((item) => item.id === 'model').currentValue, 'model-small');
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH model-specific discovery returns the newly selected model and its own reasoning options', async (t) => {
  const { cwd, patchPath, settings, requests } = fixture(t);
  const options = await discoverOptions(settings, cwd, patchPath, 'model-large');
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
  const { cwd, patchPath, settings, requests } = fixture(t);
  await assert.rejects(
    discoverOptions(settings, cwd, patchPath, 'unknown-model'),
    /Unavailable ACP configuration value for model/,
  );
  assert.deepEqual(requests(), ['initialize', 'session/new', 'session/close']);
});

test('DSH connection check observes the configured control timeout', async (t) => {
  const { cwd, settings } = fixture(t);
  await assert.rejects(testConnection({ ...settings, controlTimeoutMs: 1 }, cwd));
});
