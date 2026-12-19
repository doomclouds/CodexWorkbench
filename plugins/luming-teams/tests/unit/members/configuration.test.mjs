import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMember, parseProvider } from '../../../src/contracts/configuration.ts';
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
    { args: [] },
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
