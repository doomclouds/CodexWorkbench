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
const account = JSON.stringify(['deepseek-account', 'deepseek-flash']);
const official = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const name = 'DeepSeek-V4.1-Flash';

test('only DSH pairs are presented as model and channel without changing the provider identifier', () => {
  const saved = modelIdentityFromChoice(undefined, account, dsh, name);
  assert.equal(saved.name, name);
  assert.equal(saved.channel, 'DeepSeek Account');
  assert.equal(modelIdentityFromChoice(undefined, official, dsh).name, 'deepseek-flash');
  assert.equal(modelIdentityFromChoice(undefined, official, dsh).channel, 'DeepSeek Official');
  assert.equal(modelIdentityFromChoice(undefined, account, 'acp').name, account);
  for (const id of ['[unfinished', '["source"]', '[1,"x"]', '["","y"]', 'model-v1']) {
    assert.equal(modelIdentityFromChoice(undefined, id, dsh).name, id);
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
  const { choices, byId } = modelChoiceIndex(options, dsh);
  assert.deepEqual(
    choices.map((c) => c.id),
    values,
  );
  assert.equal(byId.get(account), choices[0]);
  assert.equal(byId.get(official), choices[1]);
  assert.deepEqual(
    choices.map((c) => c.label),
    [name + ' · DeepSeek Account', name + ' · DeepSeek Official'],
  );
  assert.equal(modelIdentityFromChoice(byId.get(account), account, dsh, 'older').name, name);
  assert.equal(modelIdentityFromChoice(undefined, account, dsh, account).name, 'deepseek-flash');
  assert.deepEqual(modelChoices([], dsh), []);
});

test('same-channel models retain the distinct route model in the full identity label', () => {
  const second = JSON.stringify(['deepseek-account', 'deepseek-flash-preview']);
  const options = [
    {
      id: 'model',
      currentValue: account,
      choices: [account, second].map((value) => ({ name, value })),
    },
  ];
  const { choices, byId } = modelChoiceIndex(options, dsh);
  assert.deepEqual(
    choices.map(({ label }) => label),
    [
      name + ' · DeepSeek Account · deepseek-flash',
      name + ' · DeepSeek Account · deepseek-flash-preview',
    ],
  );
  assert.deepEqual(
    [account, second].map((id) => modelIdentityFromChoice(byId.get(id), id, dsh).label),
    choices.map(({ label }) => label),
  );
});

test('saved names for unlisted models can be disambiguated without a live catalog', () => {
  const preview = JSON.stringify(['deepseek-account', 'deepseek-flash-preview']);
  const identities = [account, preview, account].map((id) =>
    modelIdentityFromChoice(undefined, id, dsh, name),
  );
  distinguishModelIdentities(identities);
  assert.deepEqual(
    identities.map(({ label }) => label),
    [
      name + ' · DeepSeek Account · deepseek-flash',
      name + ' · DeepSeek Account · deepseek-flash-preview',
      name + ' · DeepSeek Account · deepseek-flash',
    ],
  );
  const sharedModel = [account, account].map((id) =>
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
