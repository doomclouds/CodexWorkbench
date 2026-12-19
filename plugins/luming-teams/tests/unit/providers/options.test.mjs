import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOptions } from '../../../src/providers/acp/options.ts';
import { configure, validateEntry } from '../../../src/providers/acp/provider.ts';

test('only select options are projected, preserving provider values and excluding metadata', () => {
  assert.deepEqual(readOptions(null).entries, []);
  const options = readOptions([
    { id: 'toggle', type: 'boolean' },
    {
      id: 'model',
      type: 'select',
      currentValue: 'a/x',
      options: [
        { group: 'a', options: [{ name: 'X', value: 'a/x', description: 'private' }] },
        { group: 'b', options: [{ name: 'X', value: 'b/x' }] },
      ],
    },
  ]);
  assert.deepEqual(options.entries, [
    {
      id: 'model',
      currentValue: 'a/x',
      choices: [
        { name: 'X', value: 'a/x' },
        { name: 'X', value: 'b/x' },
      ],
    },
  ]);
});

test('uses ACP categories as stable selection roles and retains protocol option IDs', () => {
  const model = {
    id: 'provider/model-picker',
    category: 'model',
    type: 'select',
    currentValue: 'a/x',
    options: [{ name: 'X', value: 'a/x' }],
  };
  const effort = {
    id: 'provider/reasoning-picker',
    category: 'thought_level',
    type: 'select',
    currentValue: '',
    options: [{ name: 'Default', value: '' }],
  };
  const projected = readOptions([model, effort]);
  assert.deepEqual(
    projected.entries.map(({ id, currentValue }) => [id, currentValue]),
    [
      ['model', 'a/x'],
      ['reasoning_effort', ''],
    ],
  );
  assert.equal(projected.protocolIds.get('model'), model.id);
  assert.equal(projected.protocolIds.get('reasoning_effort'), effort.id);
  assert.throws(
    () => readOptions([model, { ...model, id: 'different' }]),
    /Ambiguous ACP configuration option: model/,
  );
});

test('apply model before effort, retaining existing values when omitted', async () => {
  const changes = [];
  const session = {
    options: [{ id: 'model', currentValue: 'a/x' }],
    setOption: async (...args) => changes.push(args),
  };
  await configure(session, {});
  assert.deepEqual(changes, []);
  await configure(session, { model: 'a/x', reasoningEffort: 'high' });
  assert.deepEqual(changes, [
    ['model', 'a/x'],
    ['reasoning_effort', 'high'],
  ]);
});

test('rejects a model changed by the reasoning configuration response', async () => {
  const session = {
    options: [{ id: 'model', currentValue: 'a/x' }],
    async setOption(id) {
      if (id === 'reasoning_effort') {
        this.options = [{ id: 'model', currentValue: 'b/y' }];
      }
    },
  };
  await assert.rejects(configure(session, { model: 'a/x', reasoningEffort: 'high' }), /model/);
});

test('the empty reasoning choice represents an explicit provider selection', async () => {
  const changes = [];
  const session = { setOption: async (...args) => changes.push(args) };
  await configure(session, { reasoningEffort: '' });
  assert.deepEqual(changes, [['reasoning_effort', '']]);
});

test('the optional launcher entry must be fully qualified', () => {
  assert.doesNotThrow(() => validateEntry());
  assert.doesNotThrow(() => validateEntry(process.execPath));
  assert.throws(() => validateEntry('relative/launcher.js'), /absolute provider entry path/);
});
