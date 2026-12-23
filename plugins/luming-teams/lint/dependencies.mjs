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
      'node:path',
      'node:stream',
      'node:stream/web',
      '@agentclientprotocol/sdk',
    ],
  ],
  ['./providers/deepseek-harness', ['./providers/acp', './core', './contracts', 'node:path']],
  ['./storage', ['./core', './contracts', 'node:fs', 'node:fs/promises', 'node:path', 'node:os']],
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
  ['./app', ['./bridge', './contracts', 'react', 'react-dom/client', 'lucide-react']],
  ['./bridge', ['./contracts', '@modelcontextprotocol/ext-apps']],
]);
const layerPaths = [...layers.keys()];
const scopedAccess = [
  {
    package: 'marked',
    caller: /^\.\/app\/ui\/markdown\.tsx$/u,
  },
  {
    package: 'entities',
    caller: /^\.\/app\/ui\/markdown\.tsx$/u,
  },
  {
    package: 'node:url',
    caller: /^\.\/server\/context\.ts$/u,
  },
  {
    package: 'node:crypto',
    caller: /^\.\/(?:storage\/.+|server\/tools\/(?:tasks|admin)\.ts|server\/member\/bridge\.ts)$/u,
  },
  {
    package: 'node:http',
    caller: /^\.\/server\/member\/bridge\.ts$/u,
  },
  {
    package: '@modelcontextprotocol/sdk/server/streamableHttp.js',
    caller: /^\.\/server\/member\/bridge\.ts$/u,
  },
  {
    package: 'zod',
    caller: /^\.\/(?:contracts\/.+|server\/member\/bridge\.ts)$/u,
  },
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

const uiScopes = [
  {
    module: /^\.\/(?:app\/admin(?:\/|$)|bridge\/mcp\/admin(?:\.|$)|contracts\/admin(?:\.|$))/iu,
    caller: /^\.\/(?:app\/admin\/|bridge\/mcp\/admin\.|server\/)/iu,
  },
  {
    module: /^\.\/(?:app\/card(?:\/|$)|bridge\/mcp\/card(?:\.|$))/iu,
    caller: /^\.\/(?:app\/card\/|bridge\/mcp\/card\.)/iu,
  },
];

function permitsUi(caller, target) {
  const scope = uiScopes.find((item) => item.module.test(target));
  if (scope) {
    return scope.caller.test(caller);
  }

  const sharedApp = /^\.\/app\/(?:ui|theme)\//iu.test(caller);

  return !(sharedApp && /^\.\/bridge\//iu.test(target));
}

function permitsEntryLookup(caller, node) {
  if (caller !== './providers/deepseek-harness/entry.ts' || node.type !== 'ImportDeclaration') {
    return false;
  }

  const name = node.specifiers[0]?.imported?.name;

  return (
    node.specifiers.length === 1 &&
    ((node.source.value === 'node:child_process' && name === 'execFile') ||
      (node.source.value === 'node:fs/promises' && name === 'stat'))
  );
}

const nativeImports = {
  './storage/credentials/desktop.ts': { 'node:child_process': ['execFile'] },
  './storage/credentials/system.ts': {
    'node:child_process': ['spawn'],
    'node:buffer': ['Buffer', 'isUtf8'],
    'node:process': ['env', 'platform'],
  },
  './storage/credentials/target.ts': { 'node:process': ['platform', 'env', 'execPath'] },
  './providers/acp/environment.ts': { 'node:process': ['env'] },
  './providers/deepseek-harness/secure-launch.ts': {
    'node:process': ['argv', 'env', 'exit', 'stderr'],
    'node:module': ['createRequire'],
    'node:net': ['Socket'],
    'node:fs/promises': ['mkdir', 'readdir', 'realpath', 'readFile', 'writeFile'],
  },
  './bootstrap/import-credential.ts': {
    'node:process': ['argv', 'env', 'exit', 'stderr', 'stdout'],
  },
};

function permitsProcess(layer, caller, node) {
  if (caller === './storage/configuration/model-names.ts') {
    return (
      node.type === 'ImportDeclaration' &&
      node.specifiers.every((item) => item.imported?.name === 'stderr')
    );
  }

  const allowed = ['env', 'execPath', 'platform'];

  return (
    layer === './providers/deepseek-harness' &&
    node.type === 'ImportDeclaration' &&
    node.specifiers.every((item) => allowed.includes(item.imported?.name))
  );
}

function permitsNamedImport(node, names) {
  return (
    node.type === 'ImportDeclaration' &&
    node.specifiers.length > 0 &&
    node.specifiers.every((item) => names.includes(item.imported?.name))
  );
}

function permits(layer, filename, node) {
  const specifier = node.source.value;
  const caller = sourcePath(filename);
  const names = nativeImports[caller]?.[specifier];
  if (names) {
    return permitsNamedImport(node, names);
  }
  if (specifier === 'node:process') {
    return permitsProcess(layer, caller, node);
  }

  const localImport = /^\.{1,2}\//u.test(specifier);
  if (localImport && /[\\%?#:]/u.test(specifier)) {
    return false;
  }

  const target = localImport ? sourcePath(resolve(dirname(filename), specifier)) : specifier;
  if (layer === './bootstrap' && /^\.\/providers\/acp\/provider\.ts$/u.test(target)) {
    return true;
  }
  if (!permitsUi(caller, target)) {
    return false;
  }
  if (
    localImport &&
    /^\.\/server\/mentions\//iu.test(caller) &&
    !/^\.\/(?:contracts|server\/mentions)\//iu.test(target)
  ) {
    return false;
  }
  if (layer === './server' && /^\.\/core\/(?:sessions|ports|providers)\//iu.test(target)) {
    return false;
  }

  const scope = scopedAccess.find((item) =>
    localImport ? item.module?.test(target) : item.package === target,
  );

  if (scope) {
    return scope.caller.test(caller);
  }

  const dependency = localImport ? layerOf(target) : target;

  return (
    dependency === layer ||
    layers.get(layer).includes(dependency) ||
    permitsEntryLookup(caller, node)
  );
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
