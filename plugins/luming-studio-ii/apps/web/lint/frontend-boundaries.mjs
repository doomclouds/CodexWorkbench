import { basename, dirname, relative, resolve, sep } from 'node:path';
import {
  importsRuntimeBinding,
  isErasedModuleReference,
} from '../../../../../tooling/studio-lint/module-reference.mjs';
import manifest from '../package.json' with { type: 'json' };
import { allowsConnectorRoute, connectorRoute } from './connector-route-boundary.mjs';
import embeddedMarkup from './embedded-markup.mjs';
import { isObjectEntry, objectTargets } from './objects-boundaries.mjs';
import { isRegisteredPage, pageRegistryEntries, pageRegistryFile } from './page-registry.mjs';
import { aliasTargets, contains, sourceRoot, testsRoot } from './project-paths.mjs';
import { bindingOf } from './scope.mjs';

const webRoot = dirname(sourceRoot);
const scriptExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
const moduleRoots = new Set(['pages', 'surfaces', 'data', 'platform']);
const applicationLayer = 'app';
const shellRoot = resolve(sourceRoot, 'app/shell');
const browserPlatform = resolve(sourceRoot, 'platform/browser');
const mcpPlatform = resolve(sourceRoot, 'platform/mcp');
const navigationContract = resolve(sourceRoot, 'platform/navigation');
const mcpSdkLibraries = new Set(['@modelcontextprotocol/ext-apps', '@openai/mcp-extensions/app']);
const uiDirectories = new Map([
  ['ui/base', 'base'],
  ['ui/domain/canvas', 'canvas'],
  ['ui/domain/objects', 'objects'],
]);
const dependencies = new Map([
  ['app', ['pages', 'shell', 'data', 'platform']],
  ['shell', ['base']],
  ['pages', ['surfaces', 'data', 'base']],
  ['surfaces', ['data', 'base', 'canvas', 'objects']],
  ['data', []],
  ['platform', []],
]);
const reactLibraries = new Set(['react', 'react/jsx-runtime']);
const appLibraries = new Set([...reactLibraries, 'react-dom', 'react-dom/client']);
const testLibraries = new Set([
  ...appLibraries,
  'vitest',
  'node:test',
  'node:assert',
  'node:assert/strict',
]);
const contractPackage = '@codexworkbench/luming-studio-ii-contracts';
const protocolRuntimes = new Set(['@bufbuild/protobuf', '@bufbuild/protobuf/wkt']);
const whiteboardData = resolve(sourceRoot, 'data/whiteboard');
const whiteboardSceneReader = resolve(whiteboardData, 'scene-reader/index');
const catalogData = resolve(sourceRoot, 'data/catalog');
const htmlPageData = resolve(sourceRoot, 'data/html-pages');
const workbookData = resolve(sourceRoot, 'data/workbooks');
const workbookEditorData = resolve(workbookData, 'editor');
const workDownloadData = resolve(sourceRoot, 'data/work-download');
const htmlSurfaceFile = resolve(sourceRoot, 'surfaces/html-page/HtmlPageSurface.tsx');
const workbookSurfaceFile = resolve(sourceRoot, 'surfaces/workbook/WorkbookSurface.tsx');
const documentSurface = resolve(sourceRoot, 'surfaces/document');
const documentSurfaceFile = resolve(documentSurface, 'DocumentSurface.tsx');
const documentMarkdownEditor = resolve(documentSurface, 'DocumentMarkdownEditor.tsx');
const documentPage = resolve(sourceRoot, 'pages/document');
const documentData = resolve(sourceRoot, 'data/documents');
const documentEditorLibraries = new Set([
  '@blocknote/core',
  '@blocknote/core/locales',
  '@blocknote/react',
  '@blocknote/ariakit',
  '@blocknote/ariakit/style.css',
]);
const downloadImports = {
  types: new Set(['RequestWorkDownload']),
  values: new Set(['downloadWork']),
};
const htmlDownloadBuilder = { values: new Set(['buildHtmlDownload']) };
const savedHtmlPreviewBuilder = { values: new Set(['buildPreview']) };
const workbookFormulaReferences = { values: new Set(['renameFormulaSheetReferences']) };
const archiveImportData = resolve(sourceRoot, 'data/archive-import');
const feedbackData = resolve(sourceRoot, 'data/feedback');
const sharingData = resolve(sourceRoot, 'data/sharing');
const roomsData = resolve(sourceRoot, 'data/rooms');
const roomDecoding = resolve(roomsData, 'decoding');
const roomStreamImports = new Map([
  [
    '@connectrpc/connect',
    {
      file: resolve(roomsData, 'stream.ts'),
      types: new Set(['Transport']),
      values: new Set(['Code', 'ConnectError', 'createClient']),
    },
  ],
  [
    '@connectrpc/connect-web',
    {
      file: resolve(sourceRoot, 'platform/browser/room-stream.ts'),
      values: new Set(['createGrpcWebTransport']),
    },
  ],
]);
const suggestionsData = resolve(sourceRoot, 'data/suggestions');
const whiteboardPage = resolve(sourceRoot, 'pages/whiteboard');
const htmlPage = resolve(sourceRoot, 'pages/html-page');
const htmlPageSurface = resolve(sourceRoot, 'surfaces/html-page');
const workbookPage = resolve(sourceRoot, 'pages/workbook');
const workbookSurface = resolve(sourceRoot, 'surfaces/workbook');
const openWorkbook = resolve(workbookSurface, 'OpenWorkbook.tsx');
const workbookReadImports = { values: new Set(['readWorkbookSheets']) };
const workbookEditor = resolve(workbookSurface, 'WorkbookEditor.tsx');
const workbookSave = resolve(workbookSurface, 'use-workbook-save.ts');
const workbookChartPlot = resolve(workbookSurface, 'WorkbookChartPlot.tsx');
const workbookNative = resolve(workbookData, 'native.ts');
const workbookNativeMetadata = resolve(workbookData, 'native-metadata.ts');
const workbookNativeImports = {
  types: new Set(['Cell', 'CellWithRowAndCol', 'Sheet']),
  values: new Set(['update']),
};
const workbookCharts = new Set([
  'echarts/core',
  'echarts/charts',
  'echarts/components',
  'echarts/renderers',
]);
const guestShell = resolve(shellRoot, 'AppShell.tsx');
const workbenchSurface = resolve(sourceRoot, 'surfaces/workbench');
const recycleBinSurface = resolve(sourceRoot, 'surfaces/recycle-bin');
const editorSurface = resolve(sourceRoot, 'surfaces/whiteboard-editor');
const editorSession = resolve(editorSurface, 'session');
const viewingSurface = resolve(sourceRoot, 'surfaces/whiteboard-viewing');
const exportSurface = resolve(sourceRoot, 'surfaces/whiteboard-export');
const historySurface = resolve(sourceRoot, 'surfaces/whiteboard-history');
const feedbackSurface = resolve(sourceRoot, 'surfaces/whiteboard-feedback');
const mediaSurface = resolve(sourceRoot, 'surfaces/whiteboard-media');
const sharingSurface = resolve(sourceRoot, 'surfaces/board-sharing');
const suggestionsSurface = resolve(sourceRoot, 'surfaces/board-suggestions');
const guestJoinSurface = resolve(sourceRoot, 'surfaces/guest-join');
const roomPresenceSurface = resolve(sourceRoot, 'surfaces/room-presence');
const sharedTimerSurface = resolve(sourceRoot, 'surfaces/shared-timer');
const extraWhiteboardSurfaces = new Set([
  historySurface,
  feedbackSurface,
  mediaSurface,
  sharingSurface,
  suggestionsSurface,
  roomPresenceSurface,
  sharedTimerSurface,
]);
const iconSurfaces = new Set([
  workbenchSurface,
  viewingSurface,
  exportSurface,
  ...extraWhiteboardSurfaces,
  editorSurface,
  guestJoinSurface,
  recycleBinSurface,
  htmlPageSurface,
  workbookSurface,
  documentSurface,
]);
const surfaceDataValues = new Map([
  [resolve(editorSurface, 'suggestion-preview.tsx'), ['projectBoardChanges']],
  [resolve(workbenchSurface, 'WorkbenchSurface.tsx'), ['createCatalogDirectory']],
  [workbookSurfaceFile, ['readNativeWorkbook']],
  [workbookSave, ['replaceFromNativeWorkbook']],
  [workbookEditor, ['readNativeCellValue', 'renameFormulaSheetReferences']],
  [resolve(documentSurface, 'DocumentInsert.tsx'), ['parseDocumentContent']],
  [
    resolve(documentSurface, 'DocumentBlocks.tsx'),
    ['documentTaskDependents', 'maxTaskAcceptanceLength'],
  ],
]);
const catalogIdentityValues = new Set([
  'catalogWorkId',
  'catalogWorkKey',
  'catalogWorkLabels',
  'catalogWorkSummary',
]);
const whiteboardDecoderImports = new Map([
  [
    resolve(suggestionsData, 'client.ts'),
    {
      types: new Set(['WhiteboardEditService', 'BoardEditReceipt']),
      values: new Set(['readBoardEditReceipt', 'readBoardEditChanges']),
    },
  ],
  [resolve(suggestionsData, 'contracts.ts'), { types: new Set(['BoardEditReceipt']) }],
]);
const sceneReaderImports = { types: new Set(['WhiteboardObject']) };
const roomDecoderImports = { ...sceneReaderImports, values: new Set(['readObjects']) };
const injectedSurfacePorts = new Map([
  [workbenchSurface, catalogData],
  [htmlPageSurface, htmlPageData],
  [workbookSurface, workbookData],
  [documentSurface, documentData],
  [recycleBinSurface, catalogData],
  [editorSurface, whiteboardData],
  [exportSurface, whiteboardData],
  [historySurface, whiteboardData],
  [feedbackSurface, feedbackData],
  [mediaSurface, whiteboardData],
  [sharingSurface, sharingData],
  [suggestionsSurface, suggestionsData],
  [guestJoinSurface, sharingData],
  [roomPresenceSurface, roomsData],
  [sharedTimerSurface, roomsData],
]);
const protocolOwners = new Map([
  [contractPackage + '/mcp/panel', mcpPlatform],
  [contractPackage + '/whiteboard/scene', whiteboardData],
  [contractPackage + '/whiteboard/payload', whiteboardData],
  [contractPackage + '/whiteboard/service', whiteboardData],
  [contractPackage + '/whiteboard/edits', whiteboardData],
  [contractPackage + '/whiteboard/history', whiteboardData],
  [contractPackage + '/feedback/service', feedbackData],
  [contractPackage + '/sharing/service', sharingData],
  [contractPackage + '/suggestions/service', suggestionsData],
  [contractPackage + '/rooms/service', roomsData],
  [contractPackage + '/catalog/service', catalogData],
  [contractPackage + '/html-pages/service', htmlPageData],
  [contractPackage + '/workbooks/address', workbookData],
  [contractPackage + '/documents/service', documentData],
  [contractPackage + '/documents/model', documentData],
  [contractPackage + '/archives/service', archiveImportData],
]);
const rpcData = resolve(sourceRoot, 'data/rpc');
const unaryClientModules = new Set(protocolOwners.values());
const unaryImports = { values: new Set(['createRequest']), types: new Set(['UnaryPost']) };
const protocolTestSuites = new Set(['contracts', 'fixtures', 'integration', 'support']);
const applicationTestSuites = new Set(['integration', 'support']);
const externalPath = /^(?:[\\/]|[a-z]:[\\/]|[a-z][a-z0-9+.-]*:\/\/|file:)/iu;

function stem(file) {
  return file.replace(scriptExtension, '');
}

function sourceOwner(file) {
  if (!contains(sourceRoot, file)) {
    return undefined;
  }

  for (const [directory, layer] of uiDirectories) {
    const root = resolve(sourceRoot, directory);
    if (contains(root, file)) {
      return { layer, root };
    }
  }

  const [layer, module, child] = relative(sourceRoot, file).split(sep);
  if (layer === applicationLayer) {
    if (contains(shellRoot, file)) {
      return { layer: 'shell', root: shellRoot };
    }

    return { layer, root: resolve(sourceRoot, layer) };
  }
  if (moduleRoots.has(layer) && child) {
    return { layer, root: resolve(sourceRoot, layer, module) };
  }
}

function testSuite(file) {
  if (contains(testsRoot, file)) {
    return relative(testsRoot, file).split(sep)[0];
  }
}

function isProtocol(specifier) {
  const family = specifier.split('/').slice(0, 2).join('/');

  return family === contractPackage || family === '@bufbuild/protobuf';
}

function allowedProtocol(specifier, owner, suite, file, node) {
  if (specifier === contractPackage + '/html-pages/preview') {
    return (
      file === resolve(htmlPageSurface, 'HtmlPagePreview.tsx') ||
      (file === resolve(htmlPageData, 'download.ts') &&
        isNamedImportAllowed(node, htmlDownloadBuilder)) ||
      (file === resolve(htmlPageData, 'preview.ts') &&
        isNamedImportAllowed(node, savedHtmlPreviewBuilder))
    );
  }

  const test = protocolTestSuites.has(suite);
  if (specifier === contractPackage + '/workbooks/service') {
    return file === resolve(workbookData, 'protocol.ts') || test;
  }
  if (specifier === contractPackage + '/workbooks/formula-references') {
    return (
      stem(file) === workbookEditorData && isNamedImportAllowed(node, workbookFormulaReferences)
    );
  }
  if (protocolRuntimes.has(specifier)) {
    return owner?.layer === 'data' || test;
  }

  const protocolOwner = protocolOwners.get(specifier);

  return protocolOwner !== undefined && (protocolOwner === owner?.root || test);
}

function publicEntry(file, owner) {
  if (owner.root === workbookData && stem(file) === workbookEditorData) {
    return true;
  }

  return owner.layer === 'objects'
    ? isObjectEntry(file)
    : stem(file) === resolve(owner.root, 'index');
}

function isSurfaceDataValueImport(owner, file, node) {
  const values = contains(editorSession, file)
    ? ['createWhiteboardSession']
    : surfaceDataValues.get(file);

  if (!importsRuntimeBinding(node)) {
    return false;
  }

  return node.specifiers.every(
    (member) =>
      member.type === 'ImportSpecifier' &&
      (member.importKind === 'type' ||
        values?.includes(member.imported.name) ||
        allowsCatalogSurfaceValue(owner, member.imported.name)),
  );
}

function allowsCatalogSurfaceValue(owner, name) {
  if (owner.root === workbenchSurface) {
    return name === 'defaultCatalogTagColor' || catalogIdentityValues.has(name);
  }

  return owner.root === recycleBinSurface && catalogIdentityValues.has(name);
}

function guestShellImport(file, target, targetOwner, typeOnly) {
  if (targetOwner.root === guestJoinSurface) {
    return file === guestShell && publicEntry(target, targetOwner);
  }
  if (file === guestShell && targetOwner.root === sharingData) {
    return typeOnly && publicEntry(target, targetOwner);
  }
}

function isNamedImportAllowed(node, imports) {
  if (node.type !== 'ImportDeclaration' || node.specifiers.length === 0) {
    return false;
  }
  if (!isErasedModuleReference(node) && !importsRuntimeBinding(node)) {
    return false;
  }

  return node.specifiers.every((member) => {
    if (member.type !== 'ImportSpecifier') {
      return false;
    }

    const typeOnly = node.importKind === 'type' || member.importKind === 'type';
    const allowed = typeOnly ? imports.types : imports.values;

    return allowed?.has(member.imported.name);
  });
}

function allowedNavigationImport(owner, target, targetOwner, typeOnly) {
  const consumer =
    owner.layer === applicationLayer ||
    owner.root === browserPlatform ||
    owner.root === mcpPlatform;

  return consumer && typeOnly && publicEntry(target, targetOwner);
}

function allowedRoomSceneReader(owner, file, node) {
  if (owner.root !== roomsData) {
    return false;
  }

  const imports = contains(roomDecoding, file) ? roomDecoderImports : sceneReaderImports;

  return isNamedImportAllowed(node, imports);
}

function whiteboardDataDependency(owner, target, targetOwner, file, node) {
  if (targetOwner.root !== whiteboardData) {
    return undefined;
  }
  if (stem(target) === whiteboardSceneReader) {
    return allowedRoomSceneReader(owner, file, node);
  }

  const decoderImports = whiteboardDecoderImports.get(file);

  return (
    decoderImports && publicEntry(target, targetOwner) && isNamedImportAllowed(node, decoderImports)
  );
}

function allowsHtmlPageDependency(owner, targetOwner) {
  if (targetOwner.root === htmlPageSurface) {
    return owner.root === htmlPage;
  }
  if (owner.root === htmlPage || owner.root === htmlPageSurface) {
    return targetOwner.layer === 'base' || targetOwner.root === htmlPageData;
  }

  return targetOwner.root !== htmlPageData || owner.layer === applicationLayer;
}

function allowsWorkbookDependency(owner, targetOwner) {
  if (targetOwner.root === workbookSurface) {
    return owner.root === workbookPage;
  }
  if (owner.root === workbookPage || owner.root === workbookSurface) {
    return targetOwner.layer === 'base' || targetOwner.root === workbookData;
  }

  return targetOwner.root !== workbookData || owner.layer === applicationLayer;
}

function allowsDocumentDependency(owner, targetOwner) {
  if (targetOwner.root === documentSurface) {
    return owner.root === documentPage;
  }
  if (owner.root === documentPage || owner.root === documentSurface) {
    return targetOwner.layer === 'base' || targetOwner.root === documentData;
  }

  return targetOwner.root !== documentData || owner.layer === applicationLayer;
}

function allowsLayerDependency(owner, target, targetOwner, file, node) {
  if (!dependencies.get(owner.layer)?.includes(targetOwner.layer)) {
    return false;
  }
  if (targetOwner.root === workDownloadData && owner.layer === 'surfaces') {
    return (
      (file === htmlSurfaceFile || file === workbookSurfaceFile || file === documentSurfaceFile) &&
      publicEntry(target, targetOwner) &&
      isNamedImportAllowed(node, downloadImports)
    );
  }
  if (extraWhiteboardSurfaces.has(targetOwner.root) && owner.root !== whiteboardPage) {
    return false;
  }

  return (
    allowsHtmlPageDependency(owner, targetOwner) &&
    allowsWorkbookDependency(owner, targetOwner) &&
    allowsDocumentDependency(owner, targetOwner)
  );
}

function allowsSurfaceData(owner, target, targetOwner, file, node, typeOnly) {
  if (targetOwner.root === workDownloadData) {
    return true;
  }

  const publicPort =
    targetOwner.root === injectedSurfacePorts.get(owner.root) && publicEntry(target, targetOwner);

  if (targetOwner.root === workbookData) {
    return (
      publicPort &&
      (typeOnly || (file === openWorkbook && isNamedImportAllowed(node, workbookReadImports)))
    );
  }

  return publicPort && (typeOnly || isSurfaceDataValueImport(owner, file, node));
}

function allowedUnary(owner, target, node) {
  return (
    owner.layer === 'data' &&
    unaryClientModules.has(owner.root) &&
    stem(target) === resolve(rpcData, 'unary') &&
    isNamedImportAllowed(node, unaryImports)
  );
}

function allowedLocal(owner, target, targetOwner, file, node) {
  if (!targetOwner) {
    return false;
  }
  if (targetOwner.root === owner.root) {
    return true;
  }
  if (targetOwner.root === rpcData) {
    return allowedUnary(owner, target, node);
  }
  if (targetOwner.root === workbookData && stem(target) === workbookEditorData) {
    return owner.root === workbookSurface && isSurfaceDataValueImport(owner, file, node);
  }

  const whiteboardAccess = whiteboardDataDependency(owner, target, targetOwner, file, node);
  if (whiteboardAccess !== undefined) {
    return whiteboardAccess;
  }

  const typeOnly = isErasedModuleReference(node);
  if (file === resolve(documentData, 'contracts.ts') && targetOwner.root === workDownloadData) {
    return (
      publicEntry(target, targetOwner) &&
      typeOnly &&
      isNamedImportAllowed(node, {
        types: new Set(['WorkDownload']),
      })
    );
  }
  if (targetOwner.root === navigationContract) {
    return allowedNavigationImport(owner, target, targetOwner, typeOnly);
  }

  const guestImport = guestShellImport(file, target, targetOwner, typeOnly);
  if (guestImport !== undefined) {
    return guestImport;
  }
  if (!allowsLayerDependency(owner, target, targetOwner, file, node)) {
    return false;
  }
  if (owner.layer === 'pages' && targetOwner.layer === 'data') {
    return typeOnly && publicEntry(target, targetOwner);
  }
  if (owner.layer === 'surfaces' && targetOwner.layer === 'data') {
    return allowsSurfaceData(owner, target, targetOwner, file, node, typeOnly);
  }

  return publicEntry(target, targetOwner);
}

function allowedTest(suite, target, owner) {
  if (owner) {
    return publicEntry(target, owner);
  }

  const dependent = testSuite(target);

  return dependent === suite || dependent === 'fixtures' || dependent === 'support';
}

function isPortalImport(node) {
  const member = node.specifiers?.[0];

  return (
    node.type === 'ImportDeclaration' &&
    node.specifiers.length === 1 &&
    member?.imported?.name === 'createPortal'
  );
}

function allowedLibrary(owner, specifier, node, file) {
  if (mcpSdkLibraries.has(specifier)) {
    return owner.root === mcpPlatform;
  }
  if (specifier === 'lucide-react') {
    return iconSurfaces.has(owner.root);
  }
  if (documentEditorLibraries.has(specifier)) {
    return file === documentMarkdownEditor;
  }
  if (specifier === '@fortune-sheet/react' || specifier === '@fortune-sheet/react/dist/index.css') {
    return file === workbookEditor;
  }

  if (specifier === '@fortune-sheet/core') {
    if (file === workbookNative) {
      return isNamedImportAllowed(node, workbookNativeImports);
    }

    const usesWorkbookTypes =
      file === workbookEditor || file === workbookSave || file === workbookNativeMetadata;

    return usesWorkbookTypes && isErasedModuleReference(node);
  }
  if (workbookCharts.has(specifier)) {
    return file === workbookChartPlot;
  }

  if (specifier === 'react-dom' && owner.layer !== 'app') {
    const portalsAllowed =
      owner.root === workbenchSurface ||
      file === resolve(suggestionsSurface, 'BoardSuggestionsSurface.tsx');

    return portalsAllowed && isPortalImport(node);
  }

  switch (owner.layer) {
    case 'app':
      return appLibraries.has(specifier);
    case 'shell':
    case 'pages':
    case 'surfaces':
      return reactLibraries.has(specifier);
    default:
      return false;
  }
}

export function referenceTargets(file, specifier) {
  const aliases = aliasTargets(specifier);
  if (aliases.length > 0) {
    return aliases;
  }

  if (specifier.startsWith(manifest.name + '/')) {
    const key = specifier.slice(manifest.name.length);
    const entry = Object.hasOwn(manifest.exports, '.' + key) && manifest.exports['.' + key];

    return typeof entry === 'string' ? [resolve(webRoot, entry)] : [];
  }

  return objectTargets(file, specifier);
}

const sharedPackage = '@codexworkbench/luming-studio-ii-whiteboard-shared';
const stickerArtwork = sharedPackage + '/stickers';
const stickerCatalog = resolve(sourceRoot, 'ui/domain/objects/sticker/sticker-catalog.ts');
const richTextFormat = sharedPackage + '/rich-text';
const richTextBridge = resolve(sourceRoot, 'ui/domain/objects/text/rich-text.ts');
const sectionTitle = sharedPackage + '/section-title';
const sectionTitleConsumers = new Set([
  resolve(editorSurface, 'BoardSectionNameDialog.tsx'),
  resolve(sourceRoot, 'ui/domain/objects/text/canvas-extension.tsx'),
]);

function allowsSectionTitle(file, node) {
  if (
    !sectionTitleConsumers.has(file) ||
    !importsRuntimeBinding(node) ||
    node.specifiers.length !== 1
  ) {
    return false;
  }

  const [member] = node.specifiers;
  return member.type === 'ImportSpecifier' && member.imported.name === 'normalizeSectionTitle';
}

const ownedSharedImports = new Map([
  [connectorRoute, allowsConnectorRoute],
  [sectionTitle, allowsSectionTitle],
]);

const contractBoundary = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      location: 'Place this source in a declared frontend layer and module.',
      pageRegistration: 'Register this navigation page in app/routes.ts.',
      pageRegistry: 'Declare studioPages with explicit named imports from matching page entries.',
      pageWiring: 'Use the application route registry to mount pages.',
      dependency: 'Use a declared frontend dependency through its public index.',
      literal: 'Use a literal frontend module reference without resource modifiers.',
      protocol: 'Keep generated Protobuf and codecs in the data layer.',
      reexport: 'Publish explicit local members through the frontend public index.',
      test: 'Exercise the real application through public entries and injected test ports.',
    },
  },

  create(context) {
    const file = context.physicalFilename;
    const owner = sourceOwner(file);
    const suite = testSuite(file);
    const governed = dependencies.has(owner?.layer);
    const applicationTest = applicationTestSuites.has(suite);
    const isSource = contains(sourceRoot, file);
    const isEntry = owner && governed && publicEntry(file, owner);
    const isRegistry = file === pageRegistryFile;
    const declaredPages = isRegistry ? pageRegistryEntries(context.sourceCode.ast) : undefined;

    function pageIsRegistered(targetOwner) {
      return isRegistry
        ? declaredPages?.has(basename(targetOwner.root))
        : isRegisteredPage(targetOwner.root);
    }

    function boundaryProblem(node, target) {
      const targetOwner = sourceOwner(target);
      if (targetOwner?.layer === 'pages' && !pageIsRegistered(targetOwner)) {
        return 'pageRegistration';
      }
      if (targetOwner?.layer === 'pages' && owner?.layer === 'app' && !isRegistry) {
        return 'pageWiring';
      }
      if (applicationTest) {
        return allowedTest(suite, target, targetOwner) ? undefined : 'test';
      }
      if (governed) {
        return allowedLocal(owner, target, targetOwner, file, node) ? undefined : 'dependency';
      }
      if (isSource && dependencies.has(targetOwner?.layer)) {
        return 'dependency';
      }
      if (suite && dependencies.has(targetOwner?.layer) && !publicEntry(target, targetOwner)) {
        return 'test';
      }
    }

    function packageProblem(node, specifier, reexport) {
      if (specifier.startsWith('@connectrpc/')) {
        const imports = roomStreamImports.get(specifier);
        if (reexport) {
          return 'reexport';
        }
        if (imports?.file !== file || !isNamedImportAllowed(node, imports)) {
          return 'dependency';
        }

        return;
      }

      if (governed && !allowedLibrary(owner, specifier, node, file)) {
        return 'dependency';
      }

      const privateExport = !isErasedModuleReference(node) || mcpSdkLibraries.has(specifier);
      if (governed && reexport && privateExport) {
        return 'reexport';
      }
      if (applicationTest && !testLibraries.has(specifier)) {
        return 'test';
      }
    }

    function localProblem(node, targets, reexport) {
      const publishesRuntime = reexport && !isErasedModuleReference(node);

      for (const target of targets) {
        const problem = boundaryProblem(node, target);
        if (problem) {
          return problem;
        }
        if (governed && publishesRuntime && !contains(owner.root, target)) {
          return 'reexport';
        }
      }
    }

    function referenceProblem(node, written, reexport) {
      const explicitReference = governed || applicationTest;
      if (typeof written !== 'string' || externalPath.test(written)) {
        return explicitReference ? 'literal' : undefined;
      }

      const [specifier] = written.split(/[?#]/u, 1);
      const allowsSharedImport = ownedSharedImports.get(specifier);
      if (allowsSharedImport) {
        if (reexport) {
          return 'reexport';
        }

        return written === specifier && allowsSharedImport(file, node) ? undefined : 'dependency';
      }
      if (file === stickerCatalog && written === stickerArtwork) {
        return;
      }
      if (file === richTextBridge && written === richTextFormat) {
        return;
      }

      const targets = referenceTargets(file, specifier);
      if (targets.length === 0 && isProtocol(specifier)) {
        return allowedProtocol(written, owner, suite, context.physicalFilename, node) && !reexport
          ? undefined
          : 'protocol';
      }
      if (explicitReference && specifier !== written) {
        return 'literal';
      }

      return targets.length > 0
        ? localProblem(node, targets, reexport)
        : packageProblem(node, written, reexport);
    }

    function checkReference(node, ref, reexport = false) {
      const messageId = referenceProblem(node, ref?.value, reexport);
      if (messageId) {
        context.report({ node, messageId });
      }
    }

    function checkExportedBinding(node, identifier, typeOnly = false) {
      if (identifier?.type !== 'Identifier') {
        return;
      }

      const definition = bindingOf(context.sourceCode, identifier)?.defs[0];
      if (definition?.type === 'ImportBinding') {
        const source = definition.parent.source;
        const privatePackage =
          !typeOnly || mcpSdkLibraries.has(source.value) || source.value.startsWith('@connectrpc/');

        if (ownedSharedImports.has(source.value) || (governed && privatePackage)) {
          checkReference(node, source, true);
        }
      }
    }

    return {
      Program(node) {
        if (isSource && !owner) {
          context.report({ node, messageId: 'location' });
        }
        if (owner?.layer === 'pages' && !isRegisteredPage(owner.root)) {
          context.report({ node, messageId: 'pageRegistration' });
        }
        if (isRegistry && !declaredPages) {
          context.report({ node, messageId: 'pageRegistry' });
        }
      },
      ImportDeclaration: (node) => checkReference(node, node.source),
      ImportExpression: (node) => checkReference(node, node.source),
      CallExpression(node) {
        if (node.callee.type === 'Import') {
          checkReference(node, node.arguments[0]);
        }
      },
      TSImportType: (node) =>
        checkReference(node, node.argument?.literal ?? node.argument ?? node.source),
      ExportNamedDeclaration(node) {
        if (node.source) {
          checkReference(node, node.source, true);
          return;
        }
        for (const member of node.specifiers) {
          const typeOnly = node.exportKind === 'type' || member.exportKind === 'type';
          checkExportedBinding(member, member.local, typeOnly);
        }
      },
      ExportDefaultDeclaration: (node) => checkExportedBinding(node, node.declaration),
      ExportAllDeclaration(node) {
        if (isEntry) {
          context.report({ node, messageId: 'reexport' });
          return;
        }

        checkReference(node, node.source, true);
      },
    };
  },
};

export default {
  meta: { name: 'luming-frontend' },
  rules: { 'contract-boundary': contractBoundary, 'embedded-markup': embeddedMarkup },
};
