import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function studioMcpOptions(root, dataRoot) {
  const config = JSON.parse(readFileSync(join(root, 'mcp.json'), 'utf8'));
  const entry = config.mcpServers?.['luming-studio-ii'];
  assert.equal(entry?.type, 'stdio');
  assert.equal(typeof entry.command, 'string');
  assert.equal(typeof entry.cwd, 'string');
  assert.ok(Array.isArray(entry.args));

  function expand(value) {
    assert.equal(typeof value, 'string');

    return value.replaceAll('${PLUGIN_ROOT}', () => root);
  }

  return {
    command: expand(entry.command),
    args: [...entry.args.map(expand), '--data-root', dataRoot],
    cwd: expand(entry.cwd),
    stderr: 'inherit',
  };
}
