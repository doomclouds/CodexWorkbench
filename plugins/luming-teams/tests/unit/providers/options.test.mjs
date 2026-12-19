import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectOptions } from '../../../src/providers/acp/options.ts';
import { configure, validateEntry } from '../../../src/providers/deepseek-harness/provider.ts';

test('only select options are projected, preserving provider values and excluding metadata', () => {
  assert.deepEqual(selectOptions(null), []);
  const options = selectOptions([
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
  assert.deepEqual(options, [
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
  assert.throws(() => validateEntry('relative/launcher.js'), /absolute DSH JavaScript entry path/);
});
