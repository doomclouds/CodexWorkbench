import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../src/', import.meta.url));
const layers = new Map([
  ['contracts', []],
  ['core', ['contracts']],
  ['server', ['core', 'contracts']],
  ['acp', ['core', 'contracts']],
  ['deepseek-harness', ['acp', 'core', 'contracts']],
  ['storage', ['core', 'contracts']],
  ['bootstrap', ['server', 'core', 'deepseek-harness', 'storage', 'contracts']],
  ['app', ['bridge', 'contracts']],
  ['bridge', ['contracts']],
]);
const external = new Map([
  ['contracts', ['zod']],
  ['app', ['react', 'react-dom/client']],
  ['bridge', ['@modelcontextprotocol/ext-apps']],
  ['server', ['@modelcontextprotocol/sdk/server/mcp.js']],
  ['acp', ['node:child_process', 'node:stream', 'node:stream/web', '@agentclientprotocol/sdk']],
  ['deepseek-harness', ['node:path']],
  ['storage', ['node:fs', 'node:fs/promises', 'node:path', 'node:os', 'node:crypto']],
]);

function layerOf(filename) {
  const parts = relative(source, filename).split(sep);

  if (parts[0] === 'providers' && parts.length > 2) {
    return parts[1] === 'acp' || parts[1] === 'deepseek-harness' ? parts[1] : undefined;
  }
  if (parts[0] === 'acp' || parts[0] === 'deepseek-harness') {
    return undefined;
  }

  return parts.length > 1 ? parts[0] : undefined;
}

function permits(layer, filename, node) {
  const specifier = node.source.value;
  const local = relative(source, filename).split(sep).join('/');
  if (specifier === 'node:sqlite') {
    return /^storage\/(?:database\.ts|migrations\.ts|(?:configuration|sessions)\/.+)$/u.test(local);
  }

  if (specifier === 'node:process') {
    const allowed = ['env', 'execPath', 'platform'];

    return (
      layer === 'deepseek-harness' &&
      node.type === 'ImportDeclaration' &&
      node.specifiers.every((item) => allowed.includes(item.imported?.name))
    );
  }

  if (!/^\.{1,2}\//u.test(specifier)) {
    return external.get(layer)?.includes(specifier);
  }
  if (/[\\%?#:]/u.test(specifier)) {
    return false;
  }

  const destination = resolve(dirname(filename), specifier);
  const path = relative(source, destination).split(sep).join('/');
  if (/^core\/ports\/configuration(?:\.[^/]+)?$/u.test(path)) {
    return /^(?:core\/(?:members|providers|sessions)\/|storage\/|bootstrap\/)/u.test(local);
  }

  const target = layerOf(destination);

  return target === layer || layers.get(layer).includes(target);
}

export default {
  meta: {
    type: 'problem',
    messages: {
      unknown: 'Move this source into a layer defined in SPEC.md.',
      denied: 'The {{ layer }} layer cannot reference {{ specifier }}. See SPEC.md.',
    },
  },
  create(context) {
    const filename = context.filename;
    const layer = layerOf(filename);
    if (!layers.has(layer)) {
      return { Program: (node) => context.report({ node, messageId: 'unknown' }) };
    }

    function check(node) {
      const specifier = node.source?.value;
      if (node.source && !permits(layer, filename, node)) {
        context.report({ node: node.source, messageId: 'denied', data: { layer, specifier } });
      }
    }

    return { ImportDeclaration: check, ExportNamedDeclaration: check, ExportAllDeclaration: check };
  },
};
