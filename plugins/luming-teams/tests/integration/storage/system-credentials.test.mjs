import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { createSystemCredentialStore } from '../../../src/storage/credentials/system.ts';

function temporaryTarget() {
  return `CodexWorkbench/luming-teams/test-credentials/${randomBytes(32).toString('hex')}`;
}

test('validates the credential namespace and input before invoking any system credential helper', async () => {
  for (const invalid of [
    'other-app',
    'CodexWorkbench/luming-teams/deepseek-api-key',
    temporaryTarget() + '/other',
    temporaryTarget() + '\n',
  ]) {
    assert.throws(() => createSystemCredentialStore(invalid), /Invalid Teams credential target/u);
  }
  const store = createSystemCredentialStore(temporaryTarget());
  for (const invalid of [
    '',
    '   ',
    'a\0b',
    'a\nb',
    'a\rb',
    'a b',
    'a\tb',
    '密',
    'a'.repeat(2561),
  ]) {
    await assert.rejects(store.write(invalid), /Invalid DeepSeek API key/u);
  }
});

test(
  'system credential operations round trip in a unique temporary entry',
  {
    skip:
      process.env.LUMING_TEAMS_TEST_SYSTEM_CREDENTIALS !== '1' ||
      !['win32', 'darwin'].includes(process.platform),
  },
  async () => {
    const target = temporaryTarget();
    const store = createSystemCredentialStore(target);
    const first = 'synthetic-credential-"\';&$' + randomBytes(16).toString('hex');
    const replacement = 'replacement-synthetic-' + randomBytes(16).toString('hex');
    assert.equal(await store.has(), false);
    try {
      assert.equal(await store.read(), undefined);
      await store.write(first);
      assert.equal(await store.has(), true);
      const otherInstance = createSystemCredentialStore(target);
      assert.ok((await otherInstance.read()) === first);
      await otherInstance.write(replacement);
      assert.ok((await store.read()) === replacement);
      assert.equal(await store.delete(), true);
      assert.equal(await otherInstance.has(), false);
      assert.equal(await otherInstance.read(), undefined);
      assert.equal(await otherInstance.delete(), false);
      assert.equal(await store.promptDelete(), 'missing');
    } finally {
      await store.delete();
    }
  },
);
