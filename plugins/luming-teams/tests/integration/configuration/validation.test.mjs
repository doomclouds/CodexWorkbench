import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { memberInput } from '../../support/member.mjs';

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-config-validation-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const configuration = createTeamConfiguration(directory);
  const acp = configuration.provider.create({
    name: 'Local ACP',
    kind: 'acp',
    enabled: false,
    settings: {
      entryPath: process.execPath,
      args: [],
      controlTimeoutMs: 15000,
      promptTimeoutMs: 180000,
    },
  });

  return { configuration, acp, path: join(directory, 'bindings.sqlite') };
}

test('reports corrupt member UUIDs instead of returning unusable directory entries', (t) => {
  const { configuration, path } = setup(t);
  const { members } = configuration;
  const member = members.create(memberInput());
  {
    using db = new DatabaseSync(path);
    db.prepare('UPDATE members SET id = ? WHERE id = ?').run('invalid-member-id', member.id);
  }
  assert.throws(() => members.list(), /id/u);
  assert.throws(() => members.catalog(), /id/u);
  assert.throws(() => members.candidates(), /id/u);
});

test('rejects corrupt provider record IDs in the directory and direct lookup', (t) => {
  const { configuration, acp, path } = setup(t);
  const { provider } = configuration;
  {
    using db = new DatabaseSync(path);
    db.prepare('UPDATE providers SET id = ? WHERE id = ?').run('invalid-provider-id', acp.id);
  }
  assert.throws(() => provider.list(), /id/u);
  assert.throws(() => provider.get('invalid-provider-id'), /id/u);
});

test('rejects persisted credential-bearing settings using safe validation errors', (t) => {
  const { configuration, acp, path } = setup(t);
  const { provider } = configuration;
  const marker = 'SYNTHETIC_STORED_CREDENTIAL_FOR_REGRESSION_ONLY';
  {
    using db = new DatabaseSync(path);
    const settings = JSON.stringify({ ...acp.settings, args: ['--api-key=' + marker] });
    db.prepare('UPDATE providers SET settings_json = ? WHERE id = ?').run(settings, acp.id);
  }
  const safeError = (error) =>
    error instanceof Error &&
    !error.message.includes(marker) &&
    !JSON.stringify(error).includes(marker);
  assert.throws(() => provider.get(acp.id), safeError);
  assert.throws(() => provider.list(), safeError);
});
