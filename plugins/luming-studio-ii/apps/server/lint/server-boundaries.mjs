import { isBuiltin } from 'node:module';
import { extname } from 'node:path';
import {
  importsRuntimeBinding,
  isErasedModuleReference,
} from '../../../../../tooling/studio-lint/module-reference.mjs';
import { localResolver, projectPath, serverRoot } from './project-paths.mjs';

const whiteboard = 'src/modules/whiteboard/';
const catalog = 'src/modules/catalog/';
const htmlPages = 'src/modules/html-pages/';
const documents = 'src/modules/documents/';
const workbooks = 'src/modules/workbooks/';
const archives = 'src/modules/archives/';
const feedback = 'src/modules/feedback/';
const sharing = 'src/modules/sharing/';
const rooms = 'src/modules/rooms/';
const adapterRoot = 'src/infrastructure/adapters/';
const adapterLayers = [
  ['whiteboard', 'whiteboard-adapters'],
  ['catalog', 'catalog-adapters'],
  ['html-pages', 'html-pages-adapters'],
  ['workbooks', 'workbooks-adapters'],
  ['documents', 'documents-adapters'],
  ['archives', 'archives-adapters'],
  ['feedback', 'feedback-adapters'],
  ['sharing', 'sharing-adapters'],
  ['rooms', 'rooms-adapters'],
  ['authorization', 'authorization-adapters'],
  ['board-registration', 'board-registration'],
  ['library-placement', 'library-placement'],
  ['payload-codec', 'payload-codec'],
  ['scene-codec', 'scene-codec'],
].map(([owner, layer]) => [adapterRoot + owner + '/', layer]);
const archivesPlatform = 'src/infrastructure/platform/archives/';
const httpPayload = 'src/entrypoints/http/payload';
const sceneCodecConsumers = new Set([
  'src/bootstrap/index',
  'src/entrypoints/http/board-edit-receipt',
  'src/entrypoints/http/receipt',
  'src/entrypoints/http/scene',
  'src/entrypoints/http/suggestion-routes',
]);
const layers = new Map([
  ['src/bootstrap/', 'bootstrap'],
  ['src/entrypoints/http/', 'http'],
  ['src/entrypoints/mcp/', 'mcp'],
  ['src/application/workflows/', 'workflows'],
  [whiteboard + 'application/', 'application'],
  [whiteboard + 'domain/', 'domain'],
  [whiteboard + 'ports/', 'ports'],
  [catalog + 'application/', 'catalog-application'],
  [catalog + 'domain/', 'catalog-domain'],
  [catalog + 'ports/', 'catalog-ports'],
  [htmlPages + 'application/', 'html-pages-application'],
  [htmlPages + 'domain/', 'html-pages-domain'],
  [htmlPages + 'ports/', 'html-pages-ports'],
  [workbooks + 'application/', 'workbooks-application'],
  [workbooks + 'domain/', 'workbooks-domain'],
  [workbooks + 'ports/', 'workbooks-ports'],
  [documents + 'domain/', 'documents-domain'],
  [documents + 'application/', 'documents-application'],
  [documents + 'ports/', 'documents-ports'],
  [archives + 'application/', 'archives-application'],
  [archives + 'domain/', 'archives-domain'],
  [archives + 'ports/', 'archives-ports'],
  [feedback + 'application/', 'feedback-application'],
  [feedback + 'domain/', 'feedback-domain'],
  [feedback + 'ports/', 'feedback-ports'],
  [sharing + 'application/', 'sharing-application'],
  [sharing + 'domain/', 'sharing-domain'],
  [sharing + 'ports/', 'sharing-ports'],
  [rooms + 'application/', 'rooms-application'],
  [rooms + 'domain/', 'rooms-domain'],
  [rooms + 'ports/', 'rooms-ports'],
  ...adapterLayers,
  [archivesPlatform, 'archives-platform'],
  ['src/infrastructure/platform/', 'platform'],
  ['tests/contracts/', 'contracts'],
  ['tests/unit/', 'unit'],
  ['tests/integration/archives-platform/', 'archives-platform-tests'],
  ['tests/integration/', 'integration'],
  ['tests/fixtures/', 'fixtures'],
  ['tests/support/', 'support'],
]);
const entries = new Map([
  ['bootstrap', 'src/bootstrap/index'],
  ['http', 'src/entrypoints/http/index'],
  ['mcp', 'src/entrypoints/mcp/index'],
  ['application', whiteboard + 'application/index'],
  ['domain', whiteboard + 'domain/index'],
  ['ports', whiteboard + 'ports/index'],
  ['catalog-application', catalog + 'application/index'],
  ['catalog-domain', catalog + 'domain/index'],
  ['catalog-ports', catalog + 'ports/index'],
  ['html-pages-application', htmlPages + 'application/index'],
  ['html-pages-domain', htmlPages + 'domain/index'],
  ['html-pages-ports', htmlPages + 'ports/index'],
  ['workbooks-application', workbooks + 'application/index'],
  ['workbooks-domain', workbooks + 'domain/index'],
  ['workbooks-ports', workbooks + 'ports/index'],
  ['documents-domain', documents + 'domain/index'],
  ['documents-application', documents + 'application/index'],
  ['documents-ports', documents + 'ports/index'],
  ['archives-application', archives + 'application/index'],
  ['archives-domain', archives + 'domain/index'],
  ['archives-ports', archives + 'ports/index'],
  ['feedback-application', feedback + 'application/index'],
  ['feedback-domain', feedback + 'domain/index'],
  ['feedback-ports', feedback + 'ports/index'],
  ['sharing-application', sharing + 'application/index'],
  ['sharing-domain', sharing + 'domain/index'],
  ['sharing-ports', sharing + 'ports/index'],
  ['rooms-application', rooms + 'application/index'],
  ['rooms-domain', rooms + 'domain/index'],
  ['rooms-ports', rooms + 'ports/index'],
  ...adapterLayers.map(([directory, layer]) => [layer, directory + 'index']),
  ['archives-platform', archivesPlatform + 'index'],
  ['platform', 'src/infrastructure/platform/index'],
]);
const dependencies = new Map([
  [
    'bootstrap',
    [
      'http',
      'mcp',
      'application',
      'catalog-application',
      'html-pages-application',
      'workbooks-application',
      'documents-application',
      'archives-application',
      'feedback-application',
      'sharing-application',
      'rooms-application',
      'whiteboard-adapters',
      'catalog-adapters',
      'html-pages-adapters',
      'workbooks-adapters',
      'documents-adapters',
      'archives-adapters',
      'feedback-adapters',
      'sharing-adapters',
      'rooms-adapters',
      'authorization-adapters',
      'platform',
    ],
  ],
  [
    'http',
    [
      'application',
      'catalog-application',
      'html-pages-application',
      'workbooks-application',
      'documents-application',
      'archives-application',
      'feedback-application',
      'sharing-application',
      'rooms-application',
    ],
  ],
  ['workflows', ['application']],
  ['application', ['domain', 'ports']],
  ['ports', ['domain']],
  ['whiteboard-adapters', ['ports', 'platform', 'authorization-adapters', 'payload-codec']],
  ['library-placement', ['catalog-domain', 'platform']],
  ['catalog-application', ['catalog-domain', 'catalog-ports']],
  ['catalog-ports', ['catalog-domain']],
  [
    'catalog-adapters',
    ['catalog-ports', 'catalog-domain', 'platform', 'board-registration', 'library-placement'],
  ],
  ['html-pages-application', ['html-pages-domain', 'html-pages-ports']],
  ['html-pages-ports', ['html-pages-domain']],
  ['html-pages-adapters', ['html-pages-ports', 'platform', 'library-placement']],
  ['workbooks-application', ['workbooks-domain', 'workbooks-ports']],
  ['workbooks-ports', ['workbooks-domain']],
  ['documents-application', ['documents-domain', 'documents-ports']],
  ['documents-ports', ['documents-domain']],
  ['documents-adapters', ['documents-domain', 'documents-ports', 'platform', 'library-placement']],
  ['workbooks-adapters', ['workbooks-domain', 'workbooks-ports', 'platform', 'library-placement']],
  ['archives-application', ['archives-domain', 'archives-ports']],
  ['archives-ports', ['archives-domain']],
  [
    'archives-adapters',
    [
      'archives-ports',
      'platform',
      'archives-platform',
      'authorization-adapters',
      'board-registration',
    ],
  ],
  ['feedback-application', ['feedback-domain', 'feedback-ports']],
  ['feedback-ports', ['feedback-domain']],
  ['feedback-adapters', ['feedback-ports', 'platform', 'authorization-adapters']],
  ['sharing-application', ['sharing-domain', 'sharing-ports']],
  ['sharing-ports', ['sharing-domain']],
  ['sharing-adapters', ['sharing-ports', 'platform', 'authorization-adapters']],
  ['rooms-application', ['rooms-domain', 'rooms-ports']],
  ['rooms-ports', ['rooms-domain']],
  ['rooms-adapters', ['rooms-ports', 'platform']],
  ['authorization-adapters', ['platform']],
  ['board-registration', ['platform']],
  ['contracts', ['bootstrap', 'support', 'fixtures']],
  [
    'unit',
    [
      'application',
      'domain',
      'ports',
      'catalog-application',
      'catalog-domain',
      'catalog-ports',
      'html-pages-application',
      'html-pages-domain',
      'html-pages-ports',
      'workbooks-application',
      'documents-application',
      'workbooks-domain',
      'workbooks-ports',
      'documents-ports',
      'documents-domain',
      'archives-application',
      'archives-domain',
      'archives-ports',
      'feedback-application',
      'feedback-domain',
      'feedback-ports',
      'sharing-application',
      'sharing-domain',
      'sharing-ports',
      'rooms-application',
      'rooms-domain',
      'rooms-ports',
      'fixtures',
    ],
  ],
  ['archives-platform-tests', ['archives-platform']],
  ['integration', ['bootstrap', 'support', 'fixtures']],
  [
    'support',
    [
      'platform',
      'whiteboard-adapters',
      'catalog-adapters',
      'archives-adapters',
      'feedback-adapters',
      'sharing-adapters',
      'rooms-adapters',
      'fixtures',
    ],
  ],
]);
const portLayers = new Set([
  'ports',
  'catalog-ports',
  'html-pages-ports',
  'workbooks-ports',
  'documents-ports',
  'archives-ports',
  'feedback-ports',
  'sharing-ports',
  'rooms-ports',
]);
const protocolPrefix = '@codexworkbench/luming-studio-ii-contracts/whiteboard/';
const sharedPrefix = '@codexworkbench/luming-studio-ii-whiteboard-shared/';
const connectorRoute = sharedPrefix + 'connector-route';
const assetReferences = sharedPrefix + 'asset-references';
const assetReferenceOwners = new Set([
  'application',
  'domain',
  'archives-adapters',
  'catalog-adapters',
]);
const vectorGeometryRoot = whiteboard + 'domain/vector-geometry/';
const pngRendererRoot = 'src/infrastructure/platform/png-renderer/';
const ownerLibraries = new Map([
  [
    '@codexworkbench/luming-studio-ii-contracts/html-pages/preview',
    (_layer, from) => from === thumbnailRenderer,
  ],
  [
    '@codexworkbench/luming-studio-ii-contracts/svg-image',
    (_, from) =>
      from === whiteboard + 'domain/svg-image' || from === adapterRoot + 'documents/export-figure',
  ],
  [
    '@codexworkbench/luming-studio-ii-contracts/raster-image',
    (_, from) => from === whiteboard + 'domain/image-edits',
  ],
  [
    '@codexworkbench/luming-studio-ii-contracts/documents/model',
    (layer, from) =>
      layer.startsWith('documents-') ||
      testLayers.has(layer) ||
      (layer === 'mcp' && mcpOperationProtocols.get(from)?.has(documentProtocol)),
  ],
  [assetReferences, (layer) => assetReferenceOwners.has(layer)],
  ['@resvg/resvg-wasm', (_, from) => from.startsWith(pngRendererRoot)],
  ['zod', (layer, from) => layer === 'mcp' || from === adapterRoot + 'workbooks/storage'],
]);
const catalogProtocol = '@codexworkbench/luming-studio-ii-contracts/catalog/service';
const htmlPagesProtocol = '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
const documentProtocol = '@codexworkbench/luming-studio-ii-contracts/documents/service';
const workbookProtocol = '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
const roomsProtocol = '@codexworkbench/luming-studio-ii-contracts/rooms/service';
const roomStreamRoute = 'src/entrypoints/http/room-event-stream';
const roomStreamTest = 'tests/integration/room-event-stream.test';
const mcpActivity = 'src/entrypoints/mcp/agent-activity';
const mcpContext = 'src/entrypoints/mcp/artifact-context';
const mcpActivityTest = 'tests/integration/mcp-agent-activity.test';
const mcpContextTest = 'tests/integration/mcp-artifact-context.test';
const mcpIntegrationTests = new Set([
  'tests/integration/board-suggestions.test',
  mcpActivityTest,
  mcpContextTest,
  'tests/integration/mcp-artifact-tools.test',
  'tests/integration/mcp-artifact-list.test',
  'tests/integration/mcp-composer-mentions.test',
  'tests/integration/mcp-artifact-manage.test',
  'tests/integration/mcp-artifact-share.test',
  'tests/integration/mcp-artifact-read.test',
  'tests/integration/mcp-html-page.test',
  'tests/integration/mcp-workbook.test',
  'tests/integration/mcp-document.test',
]);
const mcpTestLibraries = new Set([
  '@modelcontextprotocol/sdk/client/index.js',
  '@modelcontextprotocol/sdk/inMemory.js',
]);
const thumbnailRenderer = 'src/infrastructure/adapters/html-pages/thumbnail';
const rendererBuiltins = new Set(['child_process', 'fs/promises', 'os', 'path', 'url', 'process']);
const mcpRuntime = 'src/infrastructure/platform/mcp-runtime';
const mcpMain = 'src/bootstrap/mcp-main';
const mcpRuntimeBuiltins = new Set(['child_process', 'readline', 'process']);
const serviceLifecycle = 'src/infrastructure/platform/service-lifecycle';
const workerThreadOwners = new Set([
  'src/bootstrap/svg-preview-worker',
  'src/infrastructure/platform/svg-preview/renderer',
  'src/bootstrap/workbook-export-worker',
  'src/infrastructure/adapters/workbooks/xlsx-worker',
]);
const protocols = new Set([
  protocolPrefix + 'scene',
  protocolPrefix + 'payload',
  protocolPrefix + 'service',
  '@bufbuild/protobuf',
]);
const protocolLayers = new Set(['http', 'mcp', 'contracts', 'integration', 'support']);
const historyProtocol = protocolPrefix + 'history';
const feedbackProtocol = '@codexworkbench/luming-studio-ii-contracts/feedback/service';
const archiveProtocol = '@codexworkbench/luming-studio-ii-contracts/archives/service';
const sharingProtocol = '@codexworkbench/luming-studio-ii-contracts/sharing/service';
const suggestionProtocol = '@codexworkbench/luming-studio-ii-contracts/suggestions/service';
const agentWriteProtocol = '@codexworkbench/luming-studio-ii-contracts/agent-write/service';
const mcpCatalog = 'src/entrypoints/mcp/catalog/';
const mcpOperationProtocols = new Map([
  ['src/entrypoints/mcp/catalog/composer-mentions', new Set([documentProtocol, workbookProtocol])],
  [mcpActivity, new Set([roomsProtocol])],
  ['src/entrypoints/mcp/panel-view', new Set([roomsProtocol])],
  [mcpContext, new Set([historyProtocol, feedbackProtocol])],
  ['src/entrypoints/mcp/artifact-apply', new Set([agentWriteProtocol])],
  ['src/entrypoints/mcp/artifact-manage-tool', new Set([catalogProtocol, archiveProtocol])],
  ['src/entrypoints/mcp/artifact-share-tool', new Set([sharingProtocol])],
  ['src/entrypoints/mcp/artifact-feedback-input', new Set([feedbackProtocol])],
  ['src/entrypoints/mcp/artifact-feedback-tool', new Set([feedbackProtocol, suggestionProtocol])],
  ['src/entrypoints/mcp/artifact-export-tool', new Set([historyProtocol])],
  ['src/entrypoints/mcp/html-page-tool', new Set([htmlPagesProtocol])],
  ['src/entrypoints/mcp/document-tool', new Set([documentProtocol])],
  ['src/entrypoints/mcp/document-tool-context', new Set([documentProtocol])],
  ['src/entrypoints/mcp/workbook-tool', new Set([workbookProtocol])],
  ['src/entrypoints/mcp/workbook-tool-context', new Set([workbookProtocol])],
  ['src/entrypoints/mcp/workbook-tool-batch', new Set([workbookProtocol])],
  ['src/entrypoints/mcp/workbook-tool-values', new Set([workbookProtocol])],
  ['src/entrypoints/mcp/workbook-tool-presentation', new Set([workbookProtocol])],
  [
    'src/entrypoints/mcp/artifact-read-data',
    new Set([archiveProtocol, feedbackProtocol, historyProtocol]),
  ],
]);
const httpProtocols = new Set([
  protocolPrefix + 'edits',
  historyProtocol,
  catalogProtocol,
  htmlPagesProtocol,
  workbookProtocol,
  documentProtocol,
  archiveProtocol,
  feedbackProtocol,
  sharingProtocol,
  roomsProtocol,
  suggestionProtocol,
  agentWriteProtocol,
]);
const mcpLibraries = new Set([
  '@modelcontextprotocol/sdk/server/mcp.js',
  '@modelcontextprotocol/sdk/server/stdio.js',
  '@modelcontextprotocol/sdk/types.js',
  '@modelcontextprotocol/ext-apps/server',
  '@openai/mcp-extensions/server',
]);
const testLayers = new Set([
  'contracts',
  'unit',
  'integration',
  'archives-platform-tests',
  'fixtures',
  'support',
]);
const builtins = new Map([
  ['bootstrap', new Set(['crypto', 'os', 'path', 'process', 'url'])],
  ['http', new Set(['buffer', 'http', 'net', 'url'])],
  ['mcp', new Set(['buffer', 'stream', 'url'])],
  ['platform', new Set(['crypto', 'fs', 'fs/promises', 'os', 'path', 'sqlite', 'url'])],
  [
    'archives-platform',
    new Set([
      'buffer',
      'crypto',
      'fs',
      'fs/promises',
      'os',
      'path',
      'stream',
      'stream/promises',
      'zlib',
    ]),
  ],
]);
const testBuiltins = new Set([
  'assert',
  'assert/strict',
  'buffer',
  'child_process',
  'events',
  'fs',
  'fs/promises',
  'http',
  'net',
  'os',
  'path',
  'process',
  'test',
  'url',
  'util',
]);
const invalidSpecifier = /[?\\]|[^#]#|^(?:[/]|[a-z]:[/]|[a-z][a-z+.-]*:\/\/|file:)/iu;
const privateLibraries = new Map([
  [
    '@codexworkbench/luming-studio-ii-contracts/workbooks/formula-references',
    new Set([workbooks + 'domain/sheet-references']),
  ],
  ['@connectrpc/connect', new Set([roomStreamRoute, roomStreamTest])],
  ['@connectrpc/connect-node', new Set([roomStreamRoute, roomStreamTest])],
  ['proper-lockfile', new Set([mcpRuntime])],
  ['@fortune-sheet/formula-parser', new Set([workbooks + 'domain/formula'])],
  ['write-excel-file/universal-single-thread', new Set([adapterRoot + 'workbooks/xlsx'])],
  [
    'fflate',
    new Set([
      'tests/integration/workbook-xlsx.test',
      'tests/integration/document-export.test',
      adapterRoot + 'documents/export',
    ]),
  ],
  [
    '@codexworkbench/luming-studio-ii-contracts/workbooks/address',
    new Set([
      'src/entrypoints/mcp/workbook-tool-address',
      'src/entrypoints/mcp/workbook-tool',
      'src/entrypoints/mcp/workbook-tool-context',
      'src/entrypoints/mcp/workbook-tool-presentation',
      'src/bootstrap/document-workbook-reference',
    ]),
  ],
  ['docx', new Set([adapterRoot + 'documents/export-docx'])],
  ['marked', new Set([adapterRoot + 'documents/export-content'])],
  [
    'parse5',
    new Set([
      'src/entrypoints/mcp/artifact-context-content',
      'src/entrypoints/mcp/artifact-read-search',
    ]),
  ],
  [
    sharedPrefix + 'rich-text',
    new Set([
      whiteboard + 'domain/export-html-content',
      whiteboard + 'domain/export-svg-content',
      'src/entrypoints/mcp/artifact-read-search',
    ]),
  ],
  [
    sharedPrefix + 'stickers',
    new Set([catalog + 'domain/thumbnail-sticker', whiteboard + 'domain/export-svg-content']),
  ],
  [
    sharedPrefix + 'section-title',
    new Set([
      whiteboard + 'application/edit-content',
      whiteboard + 'application/edit-geometry',
      whiteboard + 'application/edit-geometry-tools',
      whiteboard + 'domain/geometry-style',
    ]),
  ],
  ['eslint', new Set(['tests/contracts/server-lint.test'])],
]);

function layerOf(path) {
  return [...layers].find(([prefix]) => path?.startsWith(prefix))?.[1];
}

function allowsDependency(sourceLayer, targetLayer, typeOnly, from) {
  if (from === mcpMain && targetLayer === 'http' && !typeOnly) {
    return false;
  }
  if (portLayers.has(sourceLayer) && !typeOnly) {
    return false;
  }

  return dependencies.get(sourceLayer)?.includes(targetLayer);
}

function allowsLocal(sourceLayer, targetPath, typeOnly, from) {
  if (targetPath === mcpRuntime) {
    return from === mcpMain;
  }

  const targetLayer = layerOf(targetPath);
  if (!targetLayer) {
    return false;
  }
  if (sourceLayer === targetLayer) {
    return true;
  }
  if (
    ['html-pages-domain', 'documents-domain'].includes(sourceLayer) &&
    targetLayer === 'catalog-domain'
  ) {
    return typeOnly && targetPath === entries.get(targetLayer);
  }
  if (targetLayer === 'scene-codec') {
    return targetPath === entries.get(targetLayer) && sceneCodecConsumers.has(from);
  }
  if (targetLayer === 'payload-codec' && from === httpPayload) {
    return targetPath === entries.get(targetLayer);
  }
  if (sourceLayer === 'scene-codec') {
    return (
      typeOnly &&
      (targetPath === entries.get('application') || targetPath === entries.get('rooms-application'))
    );
  }
  if (mcpIntegrationTests.has(from) && targetPath === entries.get('mcp')) {
    return true;
  }
  if (!allowsDependency(sourceLayer, targetLayer, typeOnly, from)) {
    return false;
  }

  return testLayers.has(targetLayer) || entries.get(targetLayer) === targetPath;
}

function allowsBuiltin(layer, name, from, node) {
  if (name === 'worker_threads') {
    return workerThreadOwners.has(from);
  }
  if (layer === 'http' && (name === 'net' || name === 'http')) {
    return (
      isErasedModuleReference(node) ||
      (name === 'http' &&
        importsRuntimeBinding(node) &&
        node.specifiers.every(
          (entry) =>
            entry.importKind === 'type' ||
            (entry.type === 'ImportSpecifier' && entry.imported.name === 'createServer'),
        ))
    );
  }
  if (from === thumbnailRenderer && rendererBuiltins.has(name)) {
    return true;
  }
  if (from === mcpRuntime && mcpRuntimeBuiltins.has(name)) {
    return true;
  }
  if (from === serviceLifecycle && name === 'http') {
    return true;
  }

  return builtins.get(layer)?.has(name) || (testLayers.has(layer) && testBuiltins.has(name));
}

function allowsLibrary(layer, specifier, from, node) {
  const allowsOwner = ownerLibraries.get(specifier);
  if (allowsOwner) {
    return allowsOwner(layer, from);
  }
  if (specifier === '@codexworkbench/luming-studio-ii-contracts/mcp/panel') {
    return layer === 'mcp';
  }
  if (layer === 'payload-codec') {
    return specifier === '@bufbuild/protobuf' || specifier === protocolPrefix + 'payload';
  }
  if (layer === 'scene-codec') {
    return specifier === '@bufbuild/protobuf' || specifier === protocolPrefix + 'scene';
  }
  if (mcpTestLibraries.has(specifier)) {
    return mcpIntegrationTests.has(from);
  }
  if (mcpLibraries.has(specifier)) {
    return layer === 'mcp';
  }
  if (specifier === catalogProtocol && layer === 'mcp' && from.startsWith(mcpCatalog)) {
    return true;
  }
  if (httpProtocols.has(specifier)) {
    return layer === 'mcp'
      ? (mcpOperationProtocols.get(from)?.has(specifier) ?? false)
      : protocolLayers.has(layer);
  }
  if (protocols.has(specifier)) {
    return protocolLayers.has(layer);
  }
  if (isBuiltin(specifier)) {
    return allowsBuiltin(layer, specifier.replace(/^node:/u, ''), from, node);
  }

  const sources = privateLibraries.get(specifier);
  if (sources) {
    return sources.has(from);
  }

  return specifier === 'vitest' && testLayers.has(layer);
}

function allowsConnectorRoute(node, from, file) {
  const namedImport =
    node.type === 'ImportDeclaration' &&
    node.specifiers.length > 0 &&
    node.specifiers.every(({ type }) => type === 'ImportSpecifier');

  return from.startsWith(vectorGeometryRoot) && extname(file) === '.ts' && namedImport;
}

function importBinding(sourceCode, identifier) {
  let scope = sourceCode.getScope(identifier);
  while (scope) {
    const variable = scope.set.get(identifier.name);
    if (variable) {
      return variable.defs.find(({ type }) => type === 'ImportBinding');
    }

    scope = scope.upper;
  }

  return undefined;
}

const contractBoundary = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      location: 'Place the file inside a declared server layer or test suite.',
      unresolved: 'Use a resolvable, literal module specifier.',
      dependency: 'This dependency crosses the server architecture or test boundary.',
      reexport:
        'Publish explicit local members through the server entry. Keep capabilities in their owner.',
    },
  },

  create(context) {
    const root = context.settings.studioServerRoot ?? serverRoot;
    const from = projectPath(root, context.physicalFilename);
    const layer = layerOf(from);
    if (!layer) {
      return { Program: (node) => context.report({ node, messageId: 'location' }) };
    }

    const resolveLocal = localResolver(root, context.physicalFilename);

    function inspect(node, reference, reexport = false) {
      const specifier = reference?.value;
      if (typeof specifier !== 'string' || invalidSpecifier.test(specifier)) {
        context.report({ node, messageId: 'unresolved' });
        return;
      }

      if (specifier === connectorRoute) {
        if (reexport || !allowsConnectorRoute(node, from, context.physicalFilename)) {
          context.report({ node, messageId: reexport ? 'reexport' : 'dependency' });
        }

        return;
      }
      const local = resolveLocal(specifier);
      if (local && !local.file) {
        context.report({ node, messageId: 'unresolved' });
        return;
      }

      const targetPath = local && projectPath(root, local.file);
      const typeOnly = isErasedModuleReference(node);
      const approved = local
        ? allowsLocal(layer, targetPath, typeOnly, from)
        : allowsLibrary(layer, specifier, from, node);

      if (!approved) {
        context.report({ node, messageId: 'dependency' });
        return;
      }
      const privateHttpPayload = targetPath === httpPayload;
      const crossLayerValue = !typeOnly && layerOf(targetPath) !== layer;
      if (reexport && (privateHttpPayload || crossLayerValue)) {
        context.report({ node, messageId: 'reexport' });
      }
    }

    function inspectExport(node) {
      if (node.source) {
        inspect(node, node.source, true);
        return;
      }
      for (const specifier of node.specifiers) {
        const typeOnly = node.exportKind === 'type' || specifier.exportKind === 'type';
        inspectExportedBinding(specifier, specifier.local, typeOnly);
      }
    }

    function inspectExportedBinding(node, identifier, typeOnly = false) {
      if (identifier?.type !== 'Identifier') {
        return;
      }

      const binding = importBinding(context.sourceCode, identifier);
      const source = binding?.parent?.source;
      if (source && (!typeOnly || source.value === connectorRoute)) {
        inspect(node, source, true);
      }
    }

    return {
      ImportDeclaration: (node) => inspect(node, node.source),
      ExportNamedDeclaration: inspectExport,
      ExportDefaultDeclaration: (node) => inspectExportedBinding(node, node.declaration),
      ExportAllDeclaration(node) {
        if (from === entries.get(layer)) {
          context.report({ node, messageId: 'reexport' });
          return;
        }

        inspect(node, node.source, true);
      },
      ImportExpression: (node) => inspect(node, node.source),
      TSImportType: (node) => inspect(node, node.argument?.literal ?? node.argument ?? node.source),
      CallExpression(node) {
        if (node.callee.type === 'Import') {
          inspect(node, node.arguments[0]);
        }
      },
    };
  },
};

export default { rules: { 'contract-boundary': contractBoundary } };
