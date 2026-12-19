import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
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
  const record = { ...input, id: 'agent', revision: 1, createdAt: 0, updatedAt: 0 };
  assert.deepEqual(providerRecordSchema.parse(record), record);
  assert.throws(() => providerRecordSchema.parse({ ...record, revision: 0 }), /revision/);
});
