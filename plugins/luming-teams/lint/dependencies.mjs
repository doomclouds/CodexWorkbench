import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../src/', import.meta.url));
const layers = new Map([
  ['./contracts', ['zod']],
  ['./core', ['./contracts']],
  [
    './server',
    [
      './core',
      './contracts',
      '@modelcontextprotocol/sdk/server/mcp.js',
      '@modelcontextprotocol/sdk/types.js',
    ],
  ],
  [
    './providers/acp',
    [
      './core',
      './contracts',
      'node:child_process',
      'node:stream',
      'node:stream/web',
      '@agentclientprotocol/sdk',
    ],
  ],
  ['./providers/deepseek-harness', ['./providers/acp', './core', './contracts', 'node:path']],
  [
    './storage',
    ['./core', './contracts', 'node:fs', 'node:fs/promises', 'node:path', 'node:os', 'node:crypto'],
  ],
  [
    './bootstrap',
    [
      './server',
      './core',
      './providers/deepseek-harness',
      './storage',
      './contracts',
      '@modelcontextprotocol/sdk/server/stdio.js',
    ],
  ],
  ['./app', ['./bridge', './contracts', 'react', 'react-dom/client']],
  ['./bridge', ['./contracts', '@modelcontextprotocol/ext-apps']],
]);
const layerPaths = [...layers.keys()];
const scopedAccess = [
  {
    package: 'node:sqlite',
    module: /^\.\/storage\/(?:database|schema)(?:\.[^/]+)?$/iu,
    caller: /^\.\/storage\/(?:database\.ts|schema\.ts|(?:configuration|sessions|tasks)\/.+)$/u,
  },
  {
    module: /^\.\/storage\/tasks\//iu,
    caller: /^\.\/(?:storage\/tasks|bootstrap)\//u,
  },
  {
    module: /^\.\/core\/ports\/tasks(?:\.[^/]+)?$/iu,
    caller: /^\.\/(?:core\/tasks|storage\/tasks|bootstrap)\//u,
  },
  {
    module: /^\.\/core\/tasks\/service\.(?:ts|js)$/iu,
    caller: /^\.\/(?:core\/tasks|server|bootstrap)\//u,
  },
  {
    module: /^\.\/core\/tasks\//iu,
    caller: /^\.\/core\/tasks\//u,
  },
  {
    module: /^\.\/core\/ports\/configuration(?:\.[^/]+)?$/iu,
    caller: /^\.\/(?:core\/(?:members|providers|sessions)\/|storage\/|bootstrap\/)/u,
  },
];

function sourcePath(filename) {
  return './' + relative(source, filename).split(sep).join('/');
}

function layerOf(path) {
  return layerPaths.find((layer) => path.startsWith(layer + '/'));
}

function permits(layer, filename, node) {
  const specifier = node.source.value;
  const caller = sourcePath(filename);
  if (specifier === 'node:url') {
    return caller === './server/context.ts';
  }
  if (specifier === 'node:crypto' && layer === './server') {
    return caller === './server/tools/tasks.ts';
  }

  if (specifier === 'node:process') {
    const allowed = ['env', 'execPath', 'platform'];

    return (
      layer === './providers/deepseek-harness' &&
      node.type === 'ImportDeclaration' &&
      node.specifiers.every((item) => allowed.includes(item.imported?.name))
    );
  }

  const localImport = /^\.{1,2}\//u.test(specifier);
  if (localImport && /[\\%?#:]/u.test(specifier)) {
    return false;
  }

  const target = localImport ? sourcePath(resolve(dirname(filename), specifier)) : specifier;
  if (caller.startsWith('./server/mentions/') && localImport) {
    return /^\.\/(?:contracts|server\/mentions)\//u.test(target);
  }
  if (layer === './server' && /^\.\/core\/(?:sessions|ports|providers)\//iu.test(target)) {
    return false;
  }

  const scope = scopedAccess.find((item) =>
    localImport ? item.module.test(target) : item.package === target,
  );

  if (scope) {
    return scope.caller.test(sourcePath(filename));
  }

  const dependency = localImport ? layerOf(target) : target;

  return dependency === layer || layers.get(layer).includes(dependency);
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
    const layer = layerOf(sourcePath(filename));
    if (!layer) {
      return { Program: (node) => context.report({ node, messageId: 'unknown' }) };
    }

    function check(node) {
      const specifier = node.source?.value;
      if (node.source && !permits(layer, filename, node)) {
        context.report({
          node: node.source,
          messageId: 'denied',
          data: { layer: layer.split('/').at(-1), specifier },
        });
      }
    }

    return { ImportDeclaration: check, ExportNamedDeclaration: check, ExportAllDeclaration: check };
  },
};
