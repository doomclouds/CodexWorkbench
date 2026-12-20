import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) });
const boundary = 'objects/contract-boundary';
const browser = 'base/no-browser-io';
const embeddedMarkup = 'frontend/embedded-markup';
const source = 'src/ui/domain/objects/';
const fixture = 'tests/fixtures/canvas/contents.tsx';
const consumer = 'src/surfaces/board/editor.ts';
const testDocument = 'tests/component/objects/DocumentObject.test.tsx';
const documentSpecifier = '@codexworkbench/luming-studio-ii-web/ui/domain/objects/document';
const editsProtocol = '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
const stickerArtwork = '@codexworkbench/luming-studio-ii-whiteboard-shared/stickers';
const sectionTitle = '@codexworkbench/luming-studio-ii-whiteboard-shared/section-title';
const richTextFormat = '@codexworkbench/luming-studio-ii-whiteboard-shared/rich-text';
const editingFamilies = ['table', 'svg', 'sticker', 'media'];

const rejected = [
  [
    'object registration importing the retired embedded navigation callback',
    source + 'svg/canvas-extension.tsx',
    "import type { CanvasObjectNavigation } from '../../canvas/index.js';",
  ],
  [
    'SVG opening an iframe in the canvas',
    source + 'svg/SvgObject.tsx',
    '<iframe title="SVG" srcDoc={source} />;',
    embeddedMarkup,
  ],
  [
    'SVG constructing an iframe imperatively',
    source + 'svg/SvgObject.tsx',
    "document.createElement('iframe');",
    embeddedMarkup,
  ],
  [
    'SVG injecting markup into the live DOM',
    source + 'svg/SvgObject.tsx',
    '<svg dangerouslySetInnerHTML={{ __html: source }} />;',
    embeddedMarkup,
  ],
  [
    'SVG writing untrusted markup through a DOM property',
    source + 'svg/SvgObject.tsx',
    "element['innerHTML'] = source;",
    embeddedMarkup,
  ],
  [
    'SVG injecting frame markup through a DOM attribute',
    source + 'svg/SvgObject.tsx',
    "element.setAttribute('srcdoc', source);",
    embeddedMarkup,
  ],
  [
    'SVG importing a retired object family',
    source + 'svg/SvgObject.tsx',
    "import { embedExtension } from '../embed/index.js';",
  ],
  [
    'reintroducing a retired object family implementation',
    source + 'embed/host.ts',
    'export const supported = true;',
  ],
  ...editingFamilies.map((family) => [
    family + ' registration importing the generated edit protocol',
    source + family + '/canvas-extension.tsx',
    `import type { EditObjectContentRequest } from '${editsProtocol}';`,
  ]),
  [
    'sticker registration importing a Node file API',
    source + 'sticker/canvas-extension.tsx',
    "import { readFile } from 'node:fs/promises';",
  ],
  [
    'an unrelated object importing sticker artwork',
    source + 'document/model.ts',
    `import { stickerDefinition } from '${stickerArtwork}';`,
  ],
  [
    'table registration importing an unrelated UI runtime',
    source + 'table/canvas-extension.tsx',
    "import { ref } from 'vue';",
  ],
  [
    'media registration making its own network request',
    source + 'media/canvas-extension.tsx',
    'window.fetch(path);',
    browser,
  ],
  [
    'Surface deep import',
    consumer,
    "import { normalize } from '../../ui/domain/objects/document/model.js';",
  ],
  [
    'private package import',
    consumer,
    `import { DocumentObject } from '${documentSpecifier}/index.js';`,
  ],
  [
    'fixture private import',
    fixture,
    "import { form } from '../../../src/ui/domain/objects/todo/form.js';",
  ],
  [
    'fixture external object implementation',
    fixture,
    "import { form } from '../../../src/surfaces/board/todo-form.js';",
    'canvas/contract-boundary',
  ],
  [
    'object uses a Surface service',
    source + 'todo/TodoObject.tsx',
    "import { save } from '../../../../surfaces/board/save.js';",
  ],
  [
    'object imports another family internals',
    source + 'table/TableObject.tsx',
    "import { parse } from '../text/model.js';",
  ],
  [
    'table uses the text object instead of its shared editor controls',
    source + 'table/TableObject.tsx',
    "import { textExtension } from '../text/index.js';",
  ],
  [
    'assembly imports object implementation internals',
    source + 'index.ts',
    "import { TodoObject } from './todo/TodoObject.js';",
  ],
  [
    'object imports Canvas internals',
    source + 'todo/TodoObject.tsx',
    "import { projectObject } from '../../canvas/scene/index.js';",
  ],
  [
    'implementation consumes the extension boundary directly',
    source + 'todo/TodoObject.tsx',
    "import type { CanvasObjectExtension } from '../../canvas/index.js';",
  ],
  [
    'registration imports the Canvas runtime',
    source + 'todo/canvas-extension.tsx',
    "import { Canvas } from '../../canvas/index.js';",
  ],
  [
    'registration imports the Canvas handle',
    source + 'todo/canvas-extension.tsx',
    "import type { CanvasHandle } from '../../canvas/index.js';",
  ],
  [
    'Canvas imports a body component',
    'src/ui/domain/canvas/Canvas.tsx',
    "import { DocumentObject } from '../objects/document/index.js';",
    'canvas/contract-boundary',
  ],
  [
    'object imports an unapproved library',
    source + 'document/DocumentObject.tsx',
    "import { createClient } from '@modelcontextprotocol/sdk';",
  ],
  [
    'an unrelated object imports section title validation',
    source + 'todo/canvas-extension.tsx',
    "import { normalizeSectionTitle } from '" + sectionTitle + "';",
  ],
  [
    'object bypasses the rich text format bridge',
    source + 'document/DocumentObject.tsx',
    "import { parseRichText } from '" + richTextFormat + "';",
  ],
  [
    'object test imports internals',
    testDocument,
    "import { create } from '../../../src/ui/domain/objects/document/editor.js';",
  ],
  [
    'replacing the real document in a contract test',
    testDocument,
    `import { vi as runner } from 'vitest';\nrunner.mock('${documentSpecifier}', factory);`,
    'canvas/no-test-replacement',
  ],
  ['network from an object', source + 'todo/model.ts', 'window.fetch(path);', browser],
  [
    'whiteboard objects posting messages directly',
    source + 'todo/model.ts',
    'window.postMessage(msg);',
    browser,
  ],
];

for (const [name, filePath, text, rule = boundary] of rejected) {
  test('rejects ' + name, async () => {
    const [result] = await eslint.lintText(text, { filePath });

    assert.ok(
      result.messages.some(({ ruleId }) => ruleId === rule),
      JSON.stringify(result.messages),
    );
  });
}

const accepted = [
  [
    source + 'text/canvas-extension.tsx',
    "import type { CanvasSaveConfirmation } from '../../canvas/index.js';",
  ],
  [
    source + 'text/canvas-extension.tsx',
    "import { normalizeSectionTitle } from '" + sectionTitle + "';",
  ],
  [source + 'index.ts', "import { svgExtension } from './svg/index.js';"],
  [
    source + 'svg/canvas-extension.tsx',
    "import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';",
  ],
  [source + 'svg/SvgObject.tsx', '<img alt="SVG diagram" src={sourceUrl} />;'],
  [source + 'sticker/sticker-catalog.ts', `export { stickerDefinition } from '${stickerArtwork}';`],
  [source + 'text/rich-text.ts', `export { parseRichText } from '${richTextFormat}';`],
  ...editingFamilies.map((family) => [
    source + family + '/canvas-extension.tsx',
    [
      "import type { CanvasObjectOperation, CanvasObjectViewProps } from '../../canvas/index.js';",
      '',
      'export function saveObject(view: CanvasObjectViewProps, operation: CanvasObjectOperation) {',
      '  if (view.readOnly) {',
      '    return;',
      '  }',
      '',
      '  return view.request(operation);',
      '}',
    ].join('\n'),
  ]),
  [consumer, `import { DocumentObject } from '${documentSpecifier}';`],
  [source + 'index.ts', "import { todoExtension } from './todo/index.js';"],
  [fixture, "import { TodoObject } from '../../../src/ui/domain/objects/todo/index.js';"],
  [source + 'table/TableObject.tsx', "import { RichText } from '../text/index.js';"],
  [source + 'table/TableObject.tsx', "import { InlineTextLinkEditor } from '../text/index.js';"],
  [
    source + 'table/contracts.ts',
    "import type { InlineTextFormatRequest } from '../text/index.js';",
  ],
  [
    source + 'todo/canvas-extension.tsx',
    "import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';",
  ],
  [source + 'document/editor.tsx', "import { BlockNoteEditor } from '@blocknote/core';"],
  [source + 'todo/TodoObject.tsx', "import { Button } from '../../../base/index.js';"],
  [
    testDocument,
    "import { DocumentObject } from '../../../src/ui/domain/objects/document/index.js';",
  ],
];

for (const [filePath, text] of accepted) {
  test('accepts approved object references in ' + filePath, async () => {
    const [result] = await eslint.lintText(text, { filePath });

    assert.deepEqual(result.messages, []);
  });
}
