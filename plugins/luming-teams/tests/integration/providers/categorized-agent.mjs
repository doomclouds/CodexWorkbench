import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';

const configOptions = [
  {
    id: 'local/model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'a',
    options: [
      { value: 'a', name: 'Model A' },
      { value: 'b', name: 'Model B' },
    ],
  },
  {
    id: 'local/thinking',
    name: 'Effort',
    category: 'thought_level',
    type: 'select',
    currentValue: 'low',
    options: [
      { value: 'low', name: 'Low' },
      { value: 'high', name: 'High' },
    ],
  },
];

function handle(method, params) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: 1,
        agentCapabilities: { sessionCapabilities: { close: {}, resume: {} } },
        authMethods: [],
      };
    case 'session/new':
      return { sessionId: 'categorized', configOptions };
    case 'session/set_config_option': {
      const option = configOptions.find((entry) => entry.id === params.configId);
      assert.ok(option, 'Agent must receive the original protocol config ID.');
      assert.ok(option.options.some((entry) => entry.value === params.value));
      option.currentValue = params.value;
      return { configOptions };
    }
    case 'session/close':
      return {};
    default:
      assert.fail('Unexpected request: ' + method);
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { method, params, id } = JSON.parse(line);
  const result = handle(method, params);
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
