import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkBudget,
  checkWorkbenchTools,
  measureCatalog,
  readWorkbenchCatalogs,
} from './check-mcp-budget.mjs';

function tool(name, inputSchema = { type: 'object', properties: {} }) {
  return { name, description: '查进度', inputSchema };
}

function measure(tools, instructions = '') {
  return measureCatalog({ name: 'test-plugin', displayName: '测试', instructions, tools });
}

test('charges namespace instructions once per model-visible function in UTF-8', () => {
  const tools = [
    tool('first'),
    { ...tool('second'), _meta: { ui: { visibility: ['app', 'model'] } } },
    { ...tool('panel'), _meta: { ui: { visibility: ['app'] } } },
  ];
  const base = measure(tools);
  const added = measure(tools, '确认。');
  assert.deepEqual(
    base.entries.map((entry) => entry.name),
    ['first', 'second'],
  );
  assert.equal(added.total - base.total, 18);
  const expected = {
    type: 'namespace',
    name: 'mcp__test_plugin',
    description: '',
    tools: [
      {
        type: 'function',
        name: 'first',
        description: '查进度. This tool is part of plugin `测试`.',
        strict: false,
        parameters: { type: 'object', properties: {} },
      },
    ],
  };
  assert.equal(base.entries[0].bytes, Buffer.byteLength(JSON.stringify(expected)));
});

test('normalizes parameters and charges only reachable recursive definitions', () => {
  const reference = { $ref: '#/definitions/item' };
  const definitions = { item: { type: 'array', items: reference } };
  const schema = {
    type: 'object',
    properties: { list: reference, mode: { enum: ['fast'], type: 'string' } },
    definitions,
  };
  const equivalent = {
    properties: { list: reference, mode: { const: 'fast', maxLength: 10, pattern: '^fast$' } },
    definitions: {
      ...definitions,
      unused: { type: 'array', items: { $ref: '#/definitions/unused' } },
    },
  };
  const size = (value) => measure([tool('read', value)]).total;
  assert.equal(size(equivalent), size(schema));
  assert.equal(size({ type: 'object', definitions }), size({ type: 'object' }));
  assert.throws(
    () => size({ type: 'object', properties: { list: reference } }),
    /Missing schema definition/u,
  );
  assert.ok(size(schema) > size({ type: 'object' }));
});

test('rejects a combined overflow even when both plugins fit separately', () => {
  function catalog(name, sizes) {
    return {
      name,
      entries: sizes.map((bytes, index) => ({ name: 'tool' + index, bytes })),
      total: sizes.reduce((sum, bytes) => sum + bytes, 0),
    };
  }

  const studio = catalog('studio', [8000, 8000, 8000, 8000, 8000]);
  assert.equal(checkBudget([studio, catalog('teams', [8000, 7000])]), 55000);
  assert.throws(() => checkBudget([studio, catalog('teams', [8000, 7001])]), /55001 > 55000/u);
  assert.throws(
    () => checkBudget([catalog('teams', [8001])]),
    /teams\/tool0: 8001 bytes exceeds 8000/u,
  );
});

test('shipped Studio II and Teams tools fit together without dropping team_wait', async () => {
  const catalogs = await readWorkbenchCatalogs();
  checkWorkbenchTools(catalogs);
  checkBudget(catalogs);
  const teams = catalogs.find((catalog) => catalog.name === 'luming-teams');
  assert.ok(!teams.entries.some((entry) => entry.name === 'team_admin'));
  const original = teams.entries.find((entry) => entry.name === 'team_wait');
  assert.ok(original);
  teams.entries = teams.entries.filter((entry) => entry !== original);
  assert.throws(() => checkWorkbenchTools(catalogs), /luming-teams\/team_wait/u);
});
