import { resolve, sep } from 'node:path';
import { sourceRoot } from './project-paths.mjs';

const previewFile = resolve(sourceRoot, 'surfaces/html-page/HtmlPagePreview.tsx');
const activeElements = new Set(['iframe', 'script', 'object', 'embed', 'foreignobject']);
const markupSinks = new Set([
  'dangerouslySetInnerHTML',
  'innerHTML',
  'outerHTML',
  'srcDoc',
  'srcdoc',
]);
const elementFactories = new Set(['createElement', 'createElementNS', 'jsx', 'jsxs', 'jsxDEV']);
const attributeEditors = new Set([
  'setAttribute',
  'setAttributeNS',
  'removeAttribute',
  'toggleAttribute',
]);
const frameAttributes = new Set(['sandbox', 'srcdoc']);

function memberName(node) {
  return node.computed ? node.property.value : node.property.name;
}

function containsName(names, value) {
  return typeof value === 'string' && names.has(value.toLowerCase());
}

function sandboxValue(attribute) {
  const value = attribute?.value;
  if (value?.type === 'Literal') {
    return value.value;
  }

  return value?.expression?.type === 'Literal' ? value.expression.value : undefined;
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      frame: 'Mount HTML only in the HTML page preview with an explicit restricted sandbox.',
      injection: 'Render source through an isolated preview instead of injecting markup.',
    },
  },

  create(context) {
    const preview = context.physicalFilename === previewFile;

    const privateFrame =
      !preview && context.physicalFilename.startsWith(resolve(sourceRoot, 'surfaces') + sep);

    function approvedFrame(element) {
      if (!preview || element.name.name !== 'iframe') {
        return false;
      }

      const sandboxes = element.attributes.filter((item) => item.name?.name === 'sandbox');
      return (
        sandboxes.length === 1 &&
        ['', 'allow-scripts'].includes(sandboxValue(sandboxes[0])) &&
        element.attributes.every((item) => item.type !== 'JSXSpreadAttribute')
      );
    }

    function reject(node, messageId) {
      context.report({ node, messageId });
    }

    return {
      JSXOpeningElement(node) {
        const tag = node.name.name;
        if (/^[a-z]/u.test(tag) && containsName(activeElements, tag) && !approvedFrame(node)) {
          reject(node, 'frame');
        }
      },
      JSXAttribute(node) {
        const name = node.name.name;
        if (markupSinks.has(name) && !(name === 'srcDoc' && approvedFrame(node.parent))) {
          reject(node, 'injection');
        }
      },
      MemberExpression(node) {
        const name = memberName(node);
        if (privateFrame && name === 'contentWindow') {
          reject(node, 'frame');
        }
        if (markupSinks.has(name) || name === 'insertAdjacentHTML' || name === 'sandbox') {
          reject(node, 'injection');
        }
      },
      Property(node) {
        if (
          privateFrame &&
          node.parent.type === 'ObjectPattern' &&
          (node.key.value ?? node.key.name) === 'contentWindow'
        ) {
          reject(node, 'frame');
        }
        if (
          node.parent.type === 'ObjectExpression' &&
          markupSinks.has(node.key.name ?? node.key.value)
        ) {
          reject(node, 'injection');
        }
      },
      CallExpression(node) {
        const factory =
          node.callee.type === 'MemberExpression' ? memberName(node.callee) : node.callee.name;
        const namespaced = factory === 'createElementNS' || factory === 'setAttributeNS';
        const name = node.arguments[namespaced ? 1 : 0]?.value;
        if (elementFactories.has(factory) && containsName(activeElements, name)) {
          reject(node, 'frame');
        }
        if (attributeEditors.has(factory) && containsName(frameAttributes, name)) {
          reject(node, 'injection');
        }
      },
    };
  },
};
