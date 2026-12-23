import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createCredentials, resolveCredential } from '../../../src/bootstrap/credentials.ts';
import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import { credentialTarget, installedEntry } from '../../../src/storage/credentials/target.ts';

const mac = process.platform === 'darwin';
const wrapper = 'Contents/Resources/runtime/cli/bin/dsh';

async function isolatedPath(t) {
  const root = await mkdtemp(join(tmpdir(), 'teams-desktop-'));
  const original = process.env.PATH;
  process.env.PATH = root;
  t.after(async () => {
    process.env.PATH = original;
    await rm(root, { recursive: true, force: true });
  });

  return root;
}

test(
  'macOS rejects unsigned lookalikes and stops at the first unknown dsh',
  { skip: !mac },
  async (t) => {
    const root = await isolatedPath(t);
    const fake = join(root, 'DeepSeek Harness.app', wrapper);
    await mkdir(dirname(fake), { recursive: true });
    await writeFile(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const first = join(root, 'dsh');
    await symlink(fake, first);
    assert.equal(await installedEntry(assert.fail), await realpath(fake));
    assert.equal(await credentialTarget(first, null), undefined);
    const credentials = createCredentials(root);
    await assert.rejects(credentials.authorize(null), { code: 'credential_untrusted' });
    const status = await credentials.manage('providerCredentialStatus', {
      kind: 'deepseek-harness',
      settings: { entryPath: null },
    });
    assert.equal(status.canManage, false);
    await rm(first);
    await writeFile(first, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    assert.equal(await resolveCredential(null), undefined);
  },
);

test(
  'macOS desktop fallback and PATH alias use the same signed runtime for ACP and model discovery',
  {
    skip: !mac || process.env.LUMING_TEAMS_TEST_DSH_DESKTOP !== '1',
  },
  async (t) => {
    const root = await isolatedPath(t);
    const installed = join('/Applications/DeepSeek Harness.app', wrapper);
    assert.equal(await installedEntry(assert.fail), installed);
    const fallback = await credentialTarget(installed, null);
    assert.ok(fallback?.desktopExecutable);
    const alias = join(root, 'dsh');
    await symlink(installed, alias);
    assert.deepEqual(await credentialTarget(await installedEntry(assert.fail), alias), fallback);
    const other = join(root, 'other.js');
    await writeFile(other, '');
    assert.equal(await resolveCredential(other), undefined);
    const runtime = fileURLToPath(new URL('../../../runtime/', import.meta.url));
    const credentials = createCredentials(runtime, async (entry) => {
      const binding = await resolveCredential(entry);
      assert.equal(binding?.desktopExecutable, fallback.desktopExecutable);
      return { ...binding, store: { read: async () => 'synthetic-local-acp' } };
    });
    const { provider } = createTeamConfiguration(root, credentials);
    assert.equal((await provider.testConnection(defaultProviderId)).protocolVersion, 1);
    const options = await provider.discoverOptions(defaultProviderId);
    assert.ok(
      options
        .find((item) => item.id === 'model')
        ?.choices.some((item) => item.value.includes('deepseek-official')),
    );
  },
);
