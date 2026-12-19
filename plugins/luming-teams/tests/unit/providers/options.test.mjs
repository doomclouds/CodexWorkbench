import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectOptions } from '../../../src/providers/acp/options.ts';
import { configure } from '../../../src/providers/deepseek-harness/provider.ts';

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
  const session = { setOption: async (...args) => changes.push(args) };
  await configure(session, {});
  assert.deepEqual(changes, []);
  await configure(session, { model: 'a/x', reasoningEffort: 'high' });
  assert.deepEqual(changes, [
    ['model', 'a/x'],
    ['reasoning_effort', 'high'],
  ]);
});
