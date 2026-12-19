import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultProviderId,
  memberRecordSchema,
  parseMember,
  parseProvider,
  parseProviderDraft,
  providerRecordSchema,
} from '../../../src/contracts/configuration.ts';
import { memberPrompt } from '../../../src/core/members/instructions.ts';
import { memberInput } from '../../support/member.mjs';

test('keeps opaque model IDs and distinguishes inherited effort from the provider default', () => {
  const raw = memberInput(' 前端 ', { modelId: '["a","b"]', reasoningEffort: '' });
  const saved = parseMember(raw);
  assert.equal(saved.name, '前端');
  assert.equal(saved.modelId, raw.modelId);
  assert.equal(saved.reasoningEffort, '');
  assert.equal(parseMember(memberInput()).reasoningEffort, null);
  assert.equal(
    memberPrompt(saved, '检查界面'),
    '当前职位\n前端\n\n当前职责\n遵守项目规范。\n\n本次任务\n检查界面',
  );
});

test('forbids credential, identity and permission injection in configuration', () => {
  for (const fields of [
    { id: 'another' },
    { name: '  ' },
    { avatar: '../file' },
    { instructions: '' },
    { modelId: '\uD800' },
    { providerId: 'a\0b' },
    { apiKey: 'sample' },
    { enabled: 1 },
    { revision: 123 },
  ]) {
    assert.throws(() => parseMember(memberInput('A', fields)));
  }

  const defaults = { entryPath: null, controlTimeoutMs: 15000, promptTimeoutMs: 180000 };
  for (const changes of [
    { entryPath: '' },
    { args: ['\0'] },
    { env: {} },
    { permission: 'write' },
    { controlTimeoutMs: 0 },
    { promptTimeoutMs: 2147483648 },
    { promptTimeoutMs: 3.5 },
  ]) {
    assert.throws(() =>
      parseProvider({ name: 'DSH', enabled: true, settings: { ...defaults, ...changes } }),
    );
  }
});

test('distinguishes local ACP launch arguments from the fixed DSH launcher', () => {
  const settings = {
    entryPath: 'C:/example/agent.exe',
    controlTimeoutMs: 15000,
    promptTimeoutMs: 180000,
    args: ['--profile', 'A B', ''],
  };
  const input = { name: 'ACP instance', enabled: false, settings, kind: 'acp' };
  const valid = parseProviderDraft(input);
  assert.deepEqual(valid.settings.args, settings.args);
  assert.throws(() => parseProviderDraft({ ...input, kind: 'deepseek-harness' }));
  assert.throws(() => parseProviderDraft({ ...input, settings: { ...settings, entryPath: null } }));
  assert.throws(() => parseProviderDraft({ ...input, kind: 'another-agent' }));
  assert.throws(() => parseProviderDraft({ ...input, apiKey: 'invalid' }));
  const record = {
    ...input,
    id: 'abcdef01-1234-4123-8123-456789abcdef',
    revision: 1,
    createdAt: 0,
    updatedAt: 0,
  };
  assert.deepEqual(providerRecordSchema.parse(record), record);
  assert.throws(() => providerRecordSchema.parse({ ...record, revision: 0 }), /revision/);
});

test('rejects explicit credentials in launch settings with errors that omit the supplied values', () => {
  const marker = 'SYNTHETIC_CREDENTIAL_FOR_REGRESSION_ONLY';
  const input = {
    name: 'ACP instance',
    enabled: false,
    kind: 'acp',
    settings: {
      entryPath: 'C:/example/agent.exe',
      controlTimeoutMs: 15000,
      promptTimeoutMs: 180000,
    },
  };
  const metadata = {
    id: 'abcdef01-1234-4123-8123-456789abcdef',
    revision: 1,
    createdAt: 0,
    updatedAt: 0,
  };

  for (const changes of [
    { args: ['--api-key', marker] },
    { args: ['--API_KEY=' + marker] },
    { args: ['--access-token=' + marker] },
    { args: ['--password', marker] },
    { args: ['--client-secret', marker] },
    { args: ['--secret-access-key=' + marker] },
    { args: ['--env', 'OPENAI_API_KEY=' + marker] },
    { args: ['--env=GITHUB_TOKEN=' + marker] },
    { args: ['--header', 'Authorization: Bearer ' + marker] },
    { args: ['--header', 'X-API-Key: ' + marker] },
    { args: ['https://user:' + marker + '@example.test'] },
    { args: ['https://:' + marker + '@example.test'] },
    { entryPath: 'https://user:' + marker + '@example.test/agent' },
    { entryPath: 'C:/example/agent.exe --api-key=' + marker },
  ]) {
    const unsafe = { ...input, settings: { ...input.settings, ...changes } };
    const assertSafeError = (error) =>
      error instanceof Error &&
      !error.message.includes(marker) &&
      !JSON.stringify(error).includes(marker);
    assert.throws(() => parseProviderDraft(unsafe), assertSafeError);
    const { kind, ...changesOnly } = unsafe;
    assert.throws(() => parseProvider(changesOnly), assertSafeError);
    assert.throws(() => providerRecordSchema.parse({ ...unsafe, ...metadata }), assertSafeError);
  }
  const args = [
    '--profile',
    'A B',
    '--max-tokens',
    '500',
    '--tokenizer',
    'name',
    '--api-key-file',
    'C:/local/key.txt',
  ];
  assert.deepEqual(
    parseProviderDraft({ ...input, settings: { ...input.settings, args } }).settings.args,
    args,
  );
});

test('persisted record identities accept only canonical UUIDs and the built-in provider ID', () => {
  const metadata = {
    id: 'abcdef01-1234-4123-8123-456789abcdef',
    revision: 1,
    createdAt: 0,
    updatedAt: 0,
  };
  const member = { ...memberInput(), ...metadata };
  const provider = {
    name: 'DSH',
    enabled: true,
    kind: 'deepseek-harness',
    settings: { entryPath: null, controlTimeoutMs: 15000, promptTimeoutMs: 180000 },
    ...metadata,
  };
  assert.deepEqual(memberRecordSchema.parse(member), member);
  assert.deepEqual(providerRecordSchema.parse(provider), provider);
  assert.equal(
    providerRecordSchema.parse({ ...provider, id: defaultProviderId }).id,
    defaultProviderId,
  );

  for (const id of ['bad-id', metadata.id.toUpperCase(), 'abcd0001-1234-4123-0123-456789abcdef']) {
    assert.throws(() => memberRecordSchema.parse({ ...member, id }), /id/);
    assert.throws(() => providerRecordSchema.parse({ ...provider, id }), /id/);
  }
  assert.throws(() => memberRecordSchema.parse({ ...member, id: defaultProviderId }), /id/);
  assert.throws(() => memberRecordSchema.parse({ ...member, providerId: 'bad-id' }), /providerId/);
});
