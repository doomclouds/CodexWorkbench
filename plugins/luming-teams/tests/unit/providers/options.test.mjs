import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOptions } from '../../../src/providers/acp/options.ts';
import { configure, validateEntry } from '../../../src/providers/acp/provider.ts';

test('only select options are projected, preserving provider values and excluding metadata', () => {
  assert.deepEqual(readOptions(null), []);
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
  assert.deepEqual(
    options.map((entry) => entry.view),
    [
      {
        id: 'model',
        currentValue: 'a/x',
        choices: [
          { name: 'X', value: 'a/x', group: 'a' },
          { name: 'X', value: 'b/x', group: 'b' },
        ],
      },
    ],
  );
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
    projected.map(({ view: { id, currentValue } }) => [id, currentValue]),
    [
      ['model', 'a/x'],
      ['reasoning_effort', ''],
    ],
  );
  assert.equal(projected[0].protocolId, model.id);
  assert.equal(projected[1].protocolId, effort.id);
  assert.throws(
    () => readOptions([model, { ...model, id: 'different' }]),
    /Ambiguous ACP configuration option: model/,
  );
});

test('an explicit category prevents a nonmodel selector from claiming a reserved role', () => {
  const mode = {
    id: 'model',
    category: 'mode',
    type: 'select',
    currentValue: 'read-only',
    options: [{ name: 'Read only', value: 'read-only' }],
  };
  const speed = {
    ...mode,
    id: 'reasoning_effort',
    category: 'speed',
  };
  assert.deepEqual(readOptions([mode, speed]), []);
  const model = { ...mode, id: 'actual-model', category: 'model' };
  const effort = { ...speed, id: 'actual-effort', category: 'thought_level' };
  const projected = readOptions([mode, speed, model, effort]);
  assert.deepEqual(
    projected.map(({ view: { id } }) => id),
    ['model', 'reasoning_effort'],
  );
  assert.equal(projected[0].protocolId, model.id);
  assert.equal(projected[1].protocolId, effort.id);
});

test('rejects duplicate protocol IDs even if they would have distinct roles', () => {
  const model = {
    id: 'same-picker',
    category: 'model',
    type: 'select',
    currentValue: 'a',
    options: [{ name: 'A', value: 'a' }],
  };
  assert.throws(
    () => readOptions([model, { ...model, category: 'thought_level' }]),
    /Duplicate ACP configuration option ID/,
  );
  assert.throws(
    () => readOptions([model, { id: model.id, type: 'boolean', currentValue: true }]),
    /Duplicate ACP configuration option ID/,
  );

  for (const id of ['', undefined, null, 1]) {
    assert.throws(() => readOptions([{ ...model, id }]), /Invalid ACP configuration option ID/);
  }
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
