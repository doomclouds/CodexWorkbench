import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { McpError } from '@modelcontextprotocol/sdk/types.js';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { connectTeam, context } from '../../support/mcp.mjs';

const marker = 'SYNTHETIC_MCP_CREDENTIAL_FOR_REGRESSION_ONLY';

async function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-mcp-credentials-'));
  const project = join(directory, 'workspace');
  mkdirSync(project);
  const { provider } = createTeamConfiguration(directory);
  const input = {
    name: 'Local ACP',
    kind: 'acp',
    enabled: false,
    settings: {
      entryPath: process.execPath,
      args: ['--max-tokens', '100'],
      controlTimeoutMs: 15000,
      promptTimeoutMs: 180000,
    },
  };
  const existing = provider.create(input);
  const before = provider.list();
  const connection = await connectTeam(directory, {
    confirm: async () => ({ action: 'accept', content: { confirm: true } }),
  });
  t.after(async () => {
    await connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  return { directory, metadata: context(project), connection, provider, input, existing, before };
}

async function expectRejected(connection, metadata, tool, args) {
  const response = await connection.call(tool, args, metadata).catch((error) => {
    assert.ok(error instanceof McpError);
    return error;
  });
  assert.ok(response instanceof McpError || response.isError);
  if (response instanceof McpError) {
    assert.ok(!response.message.includes(marker));
  }
  assert.ok(!JSON.stringify(response).includes(marker));
}

function assertUnchanged({ connection, provider, before, directory }) {
  assert.deepEqual(provider.list(), before);
  assert.equal(connection.elicitations.length, 0);
  assert.ok(!readFileSync(join(directory, 'bindings.sqlite')).includes(marker));
}

test('rejects model credential arguments before showing confirmation or saving any configuration', async (t) => {
  const fixture = await setup(t);
  const { connection, metadata, input, existing } = fixture;
  for (const changes of [
    { args: ['--api-key', marker] },
    { args: ['--api-key=' + marker] },
    { args: ['--env', 'OPENAI_API_KEY=' + marker] },
    { entryPath: process.execPath + ' --password=' + marker },
  ]) {
    const settings = { ...input.settings, ...changes };
    await expectRejected(connection, metadata, 'team_provider_create', {
      ...input,
      name: 'Candidate',
      settings,
    });
    await expectRejected(connection, metadata, 'team_provider_update', {
      providerId: existing.id,
      expectedRevision: existing.revision,
      changes: { settings },
    });
  }
  assertUnchanged(fixture);
});

test('rejects panel credential-bearing settings before saving any configuration', async (t) => {
  const fixture = await setup(t);
  const { connection, metadata, input, existing } = fixture;
  const opened = await connection.invoke('team_manage', {}, metadata);
  const adminToken = opened._meta.adminToken;
  for (const changes of [
    { args: ['--api-key', marker] },
    { args: ['--api-key=' + marker] },
    { entryPath: process.execPath + ' --password=' + marker },
  ]) {
    const settings = { ...input.settings, ...changes };
    await expectRejected(connection, metadata, 'team_admin', {
      adminToken,
      command: { action: 'createProvider', input: { ...input, name: 'Candidate', settings } },
    });
    await expectRejected(connection, metadata, 'team_admin', {
      adminToken,
      command: {
        action: 'updateProvider',
        providerId: existing.id,
        expectedRevision: existing.revision,
        changes: { settings },
      },
    });
  }
  assertUnchanged(fixture);
});
