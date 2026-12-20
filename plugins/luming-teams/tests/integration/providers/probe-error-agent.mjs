import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';

const code = Number(process.argv[2]);

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { id, method } = JSON.parse(line);
  if (method === 'initialize') {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: 1,
          agentCapabilities: { sessionCapabilities: { resume: {}, close: {} } },
          authMethods: [],
        },
      }) + '\n',
    );
  } else {
    assert.equal(method, 'session/new');
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id,
        error: { code, message: 'Authentication required SECRET' },
      }) + '\n',
    );
  }
}
