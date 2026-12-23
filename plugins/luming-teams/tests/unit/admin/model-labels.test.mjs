import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  distinguishModelIdentities,
  effortLabel,
  modelChoiceIndex,
  modelChoices,
  modelIdentityFromChoice,
} from '../../../src/app/admin/forms/model-labels.ts';

const dsh = 'deepseek-harness';
const gateway = JSON.stringify(['research-gateway', 'deepseek-flash']);
const official = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const retired = JSON.stringify(['deepseek-account', 'deepseek-flash']);
const name = 'DeepSeek-V4.1-Flash';

test('only DSH pairs are presented as model and channel without changing the provider identifier', () => {
  const saved = modelIdentityFromChoice(undefined, gateway, dsh, name);
  assert.equal(saved.name, name);
  assert.equal(saved.channel, 'research-gateway');
  assert.equal(modelIdentityFromChoice(undefined, official, dsh).name, 'deepseek-flash');
  assert.equal(modelIdentityFromChoice(undefined, official, dsh).channel, 'DeepSeek API');
  assert.equal(modelIdentityFromChoice(undefined, gateway, 'acp').name, gateway);
  for (const id of ['[unfinished', '["source"]', '[1,"x"]', '["","y"]', 'model-v1']) {
    assert.equal(modelIdentityFromChoice(undefined, id, dsh).name, id);
  }
  assert.equal(effortLabel('high'), 'High');
  assert.equal(effortLabel('max'), 'Max');
  assert.equal(effortLabel('MAX-1'), 'MAX-1');
});

test('a saved retired DSH route shows its model and disabled status without relabeling it as API', () => {
  const saved = modelIdentityFromChoice(undefined, retired, dsh, name);
  assert.equal(saved.id, retired);
  assert.equal(saved.name, name);
  assert.equal(saved.channel, '原渠道已停用');
  assert.equal(saved.compactLabel, name + ' · 原渠道已停用');
  assert.equal(modelIdentityFromChoice(undefined, retired, 'acp').label, retired);
});

test('live choices supersede display hints and disambiguate channels, leaving selection values intact', () => {
  const values = [gateway, official];
  const options = [
    { id: 'model', currentValue: official, choices: values.map((value) => ({ name, value })) },
  ];
  const { choices, byId } = modelChoiceIndex(options, dsh);
  assert.deepEqual(
    choices.map((c) => c.id),
    values,
  );
  assert.equal(byId.get(gateway), choices[0]);
  assert.equal(byId.get(official), choices[1]);
  assert.deepEqual(
    choices.map((c) => c.label),
    [name + ' · research-gateway', name + ' · DeepSeek API'],
  );
  assert.equal(modelIdentityFromChoice(byId.get(gateway), gateway, dsh, 'older').name, name);
  assert.equal(modelIdentityFromChoice(undefined, gateway, dsh, gateway).name, 'deepseek-flash');
  assert.deepEqual(modelChoices([], dsh), []);
});

test('same-channel models retain the distinct route model in the full identity label', () => {
  const second = JSON.stringify(['research-gateway', 'deepseek-flash-preview']);
  const options = [
    {
      id: 'model',
      currentValue: gateway,
      choices: [gateway, second].map((value) => ({ name, value })),
    },
  ];
  const { choices, byId } = modelChoiceIndex(options, dsh);
  assert.deepEqual(
    choices.map(({ label }) => label),
    [
      name + ' · research-gateway · deepseek-flash',
      name + ' · research-gateway · deepseek-flash-preview',
    ],
  );
  assert.deepEqual(
    [gateway, second].map((id) => modelIdentityFromChoice(byId.get(id), id, dsh).label),
    choices.map(({ label }) => label),
  );
});

test('saved names for unlisted models can be disambiguated without a live catalog', () => {
  const preview = JSON.stringify(['research-gateway', 'deepseek-flash-preview']);
  const identities = [gateway, preview, gateway].map((id) =>
    modelIdentityFromChoice(undefined, id, dsh, name),
  );
  distinguishModelIdentities(identities);
  assert.deepEqual(
    identities.map(({ label }) => label),
    [
      name + ' · research-gateway · deepseek-flash',
      name + ' · research-gateway · deepseek-flash-preview',
      name + ' · research-gateway · deepseek-flash',
    ],
  );
  const sharedModel = [gateway, gateway].map((id) =>
    modelIdentityFromChoice(undefined, id, dsh, name),
  );
  distinguishModelIdentities(sharedModel);
  assert.deepEqual(
    sharedModel.map(({ compactLabel }) => compactLabel),
    [name, name],
  );

  const nonDsh = ['vendor/flash', 'vendor/preview'].map((id) =>
    modelIdentityFromChoice(undefined, id, 'acp', name),
  );
  distinguishModelIdentities(nonDsh);
  assert.deepEqual(
    nonDsh.map(({ label }) => label),
    [name + ' · vendor/flash', name + ' · vendor/preview'],
  );
});
