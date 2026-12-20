import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  effortLabel,
  modelChoices,
  modelIdentity,
} from '../../../src/app/admin/forms/model-labels.ts';

const dsh = 'deepseek-harness';
const account = JSON.stringify(['deepseek-account', 'deepseek-flash']);
const official = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const name = 'DeepSeek-V4.1-Flash';

test('only DSH pairs are presented as model and channel without changing the provider identifier', () => {
  const saved = modelIdentity([], account, dsh, name);
  assert.equal(saved.name, name);
  assert.equal(saved.channel, 'DeepSeek Account');
  assert.equal(modelIdentity([], official, dsh).name, 'deepseek-flash');
  assert.equal(modelIdentity([], official, dsh).channel, 'DeepSeek Official');
  assert.equal(modelIdentity([], account, 'acp').name, account);
  for (const id of ['[unfinished', '["source"]', '[1,"x"]', '["","y"]', 'model-v1']) {
    assert.equal(modelIdentity([], id, dsh).name, id);
  }
  assert.equal(effortLabel('high'), 'High');
  assert.equal(effortLabel('max'), 'Max');
  assert.equal(effortLabel('MAX-1'), 'MAX-1');
});

test('live choices supersede display hints and disambiguate channels, leaving selection values intact', () => {
  const values = [account, official];
  const options = [
    { id: 'model', currentValue: official, choices: values.map((value) => ({ name, value })) },
  ];
  const choices = modelChoices(options, dsh);
  assert.deepEqual(
    choices.map((c) => c.id),
    values,
  );
  assert.deepEqual(
    choices.map((c) => c.label),
    [name + ' · DeepSeek Account', name + ' · DeepSeek Official'],
  );
  assert.equal(modelIdentity(options, account, dsh, 'older').name, name);
  assert.equal(modelIdentity([], account, dsh, account).name, 'deepseek-flash');
  assert.deepEqual(modelChoices([], dsh), []);
});
