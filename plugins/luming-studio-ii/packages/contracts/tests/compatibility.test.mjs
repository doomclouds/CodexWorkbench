import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const contractsRoot = fileURLToPath(new URL('../', import.meta.url));
const checkCompatibility = join(contractsRoot, 'check-compatibility.mjs');

function checkCandidate(context, replaceOffset) {
  const directory = mkdtempSync(join(tmpdir(), 'studio-proto-candidate-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(join(contractsRoot, 'proto'), join(directory, 'proto'), { recursive: true });
  cpSync(join(contractsRoot, 'buf.yaml'), join(directory, 'buf.yaml'));
  const catalog = join(directory, 'proto', 'luming', 'studio', 'v1', 'board_catalog_service.proto');
  const input = readFileSync(catalog, 'utf8').replaceAll('\r\n', '\n');
  const request = /message ListBoardsRequest \{[^}]*?optional uint32 offset = 6;/u;
  assert.match(input, request);
  writeFileSync(catalog, input.replace(request, replaceOffset));

  const result = spawnSync(process.execPath, [checkCompatibility], {
    cwd: directory,
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
  if (result.error) {
    throw result.error;
  }

  return { status: result.status, output: result.stdout + result.stderr };
}

test('accepts an optional field added without reusing a published tag', (context) => {
  const result = checkCandidate(
    context,
    (match) => match + '\n  optional string compatibility_test_cursor = 9001;',
  );
  assert.equal(result.status, 0, result.output);
});

test('rejects changing the published list offset tag while preserving the field name', (context) => {
  const result = checkCandidate(context, (match) => match.replace('offset = 6;', 'offset = 9001;'));
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /field "6" with name "offset" on message "ListBoardsRequest"/u);
});
