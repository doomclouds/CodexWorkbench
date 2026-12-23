import assert from 'node:assert/strict';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [script, patch] = process.argv.slice(2);
const pipe = new Socket({ fd: 3, readable: true, writable: false });
const chunks = [];
for await (const chunk of pipe) {
  chunks.push(chunk);
}
assert.equal(Buffer.concat(chunks).toString('utf8'), 'synthetic');

process.env.LUMING_ACP_FIXTURE_PHASE_TRACE = join(process.cwd(), 'sessions', 'trace.ndjson');
process.argv.splice(2, 2, '--profile', 'acp', '--patch', patch);
await import(pathToFileURL(script).href);
