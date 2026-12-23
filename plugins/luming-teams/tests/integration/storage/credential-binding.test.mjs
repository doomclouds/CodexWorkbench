import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCredentials } from '../../../src/bootstrap/credentials.ts';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { adminInput } from '../../../src/contracts/admin.ts';
import { agentEnvironment } from '../../../src/providers/acp/environment.ts';
import { credentialTarget } from '../../../src/storage/credentials/target.ts';

async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'teams-credential-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('a different script, package or boot implementation cannot reuse the enrolled target', async (t) => {
  const root = await temporary(t);
  const dsh = join(root, 'node_modules', '@deepseek-ai', 'dsh');
  const script = join(dsh, 'lib', 'bin.js');
  const boot = join(dsh, 'lib', 'profile-boot.js');
  const other = join(root, 'bin.js');
  await mkdir(join(dsh, 'lib'), { recursive: true });
  const manifest = join(dsh, 'package.json');
  await writeFile(
    manifest,
    JSON.stringify({ name: '@deepseek-ai/dsh', version: '1', bin: { dsh: 'lib/bin.js' } }),
  );
  await writeFile(script, 'original');
  await writeFile(boot, 'profile');
  await writeFile(other, 'original');
  const enrolled = await credentialTarget(script, null);
  assert.equal(enrolled.script, await realpath(script));
  assert.deepEqual(await credentialTarget(script, script), enrolled);
  assert.equal(await credentialTarget(script, other), undefined);
  assert.equal(await credentialTarget(other, null), undefined);
  await writeFile(boot, 'changed');
  assert.notEqual((await credentialTarget(script, null)).target, enrolled.target);
  await writeFile(boot, 'profile');
  await writeFile(script, 'changed');
  assert.notEqual((await credentialTarget(script, null)).target, enrolled.target);
  await writeFile(
    manifest,
    JSON.stringify({ name: 'different', version: '1', bin: { dsh: 'lib/bin.js' } }),
  );
  assert.equal(await credentialTarget(script, null), undefined);
});

test('only native prompts change credentials and admin responses never read or contain the key', async (t) => {
  const root = await temporary(t);
  const key = randomUUID();
  const calls = [];
  let saved = false;
  const store = {
    has() {
      return saved;
    },
    async read() {
      calls.push('read');
      return saved ? key : undefined;
    },
    promptUpdate() {
      calls.push('update');
      saved = true;
      return 'saved';
    },
    promptDelete() {
      calls.push('delete');
      return 'cancelled';
    },
  };
  const credentials = createCredentials(root, async (entry) =>
    entry === null ? { script: 'verified', store } : undefined,
  );
  const { provider } = createTeamConfiguration(root, credentials);
  const { id, revision } = provider.list().find((p) => p.kind === 'deepseek-harness');
  const command = { action: 'setProviderCredential', providerId: id, expectedRevision: revision };
  const input = { adminToken: randomUUID(), command };
  assert.ok(adminInput.safeParse(input).success);
  for (const extra of [{ key }, { value: key }, { entryPath: key }, { target: key }]) {
    assert.equal(
      adminInput.safeParse({ ...input, command: { ...command, ...extra } }).success,
      false,
    );
  }
  await assert.rejects(provider.credential(command.action, id, revision + 1), /revision conflict/u);
  assert.equal(await credentials.authorize('other'), undefined);
  assert.deepEqual(calls, []);
  await assert.rejects(credentials.authorize(null), { code: 'credential_unavailable' });
  const results = [];
  for (const action of [
    'providerCredentialStatus',
    'setProviderCredential',
    'deleteProviderCredential',
  ]) {
    results.push(await provider.credential(action, id, revision));
  }
  assert.deepEqual(
    results.map((r) => [r.status, r.configured]),
    [
      ['current', false],
      ['changed', true],
      ['cancelled', true],
    ],
  );
  assert.deepEqual(calls, ['read', 'update', 'delete']);
  const grant = await credentials.authorize(null);
  assert.equal(grant.sendCredential(), key);
  assert.ok(!JSON.stringify({ grant, results }).includes(key));
});

test('generic ACP and npm environments exclude the original key and leave the parent unchanged', () => {
  const name = 'DEEPSEEK_API_KEY';
  const original = process.env[name];
  const synthetic = randomUUID();
  try {
    process.env[name] = synthetic;
    assert.equal(agentEnvironment()[name], undefined);
    assert.equal(process.env[name], synthetic);
  } finally {
    if (original === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = original;
    }
  }
});
