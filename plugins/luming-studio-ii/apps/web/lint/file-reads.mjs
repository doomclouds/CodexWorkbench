import { bindingOf } from './scope.mjs';

const nativeFiles = new Set(['Blob', 'File', 'Response']);
const nativeFileInputs = new Set(['DataTransfer', 'HTMLInputElement']);
const nativeFileLists = new Set(['FileList']);
const readMembers = new Set(['arrayBuffer', 'body', 'bytes', 'stream', 'text']);

function memberName(node, computed) {
  return computed ? node.value : (node.name ?? node.value);
}

function nativeName(source, identifier, names) {
  return (
    identifier?.type === 'Identifier' &&
    names.has(identifier.name) &&
    !bindingOf(source, identifier)?.defs.length
  );
}

function nativeType(source, type, names, visited = new Set()) {
  if (type?.type === 'TSUnionType' || type?.type === 'TSIntersectionType') {
    return type.types.some((member) => nativeType(source, member, names, new Set(visited)));
  }
  if (type?.type !== 'TSTypeReference' || type.typeName.type !== 'Identifier') {
    return false;
  }
  if (nativeName(source, type.typeName, names)) {
    return true;
  }

  const definition = bindingOf(source, type.typeName)?.defs[0]?.node;
  if (definition?.type !== 'TSTypeAliasDeclaration' || visited.has(definition)) {
    return false;
  }

  visited.add(definition);
  return nativeType(source, definition.typeAnnotation, names, visited);
}

function fileList(source, expression) {
  if (expression.type === 'MemberExpression') {
    return (
      memberName(expression.property, expression.computed) === 'files' &&
      nativeValue(source, expression.object, nativeFileInputs)
    );
  }

  return nativeValue(source, expression, nativeFileLists);
}

function selectedFile(source, expression) {
  if (expression.type === 'MemberExpression' && expression.computed) {
    return fileList(source, expression.object);
  }

  if (expression.type === 'CallExpression' && expression.callee.type === 'MemberExpression') {
    const { object, property, computed } = expression.callee;

    return memberName(property, computed) === 'item' && fileList(source, object);
  }

  return false;
}

function nativeValue(source, receiver, names, visited = new Set()) {
  switch (receiver?.type) {
    case 'TSAsExpression':
    case 'TSTypeAssertion':
      return (
        nativeType(source, receiver.typeAnnotation, names) ||
        nativeValue(source, receiver.expression, names, visited)
      );
    case 'TSNonNullExpression':
    case 'ChainExpression':
      return nativeValue(source, receiver.expression, names, visited);
    case 'NewExpression':
      return nativeName(source, receiver.callee, names);
    case 'Identifier': {
      const definition = bindingOf(source, receiver)?.defs[0];
      if (!definition || visited.has(definition)) {
        return false;
      }

      visited.add(definition);
      if (nativeType(source, definition.name.typeAnnotation?.typeAnnotation, names)) {
        return true;
      }

      return (
        definition.type === 'Variable' &&
        definition.node.id.type === 'Identifier' &&
        nativeValue(source, definition.node.init, names, visited)
      );
    }
    default:
      return (
        names === nativeFiles &&
        receiver !== undefined &&
        receiver !== null &&
        selectedFile(source, receiver)
      );
  }
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { capability: 'Read selected files through an injected platform capability.' },
  },
  create(context) {
    function inspectPattern(pattern, receiver) {
      if (
        pattern.type !== 'ObjectPattern' ||
        !nativeValue(context.sourceCode, receiver, nativeFiles)
      ) {
        return;
      }

      for (const property of pattern.properties) {
        if (
          property.type === 'Property' &&
          readMembers.has(memberName(property.key, property.computed))
        ) {
          context.report({ node: property, messageId: 'capability' });
        }
      }
    }

    return {
      MemberExpression(node) {
        if (
          readMembers.has(memberName(node.property, node.computed)) &&
          nativeValue(context.sourceCode, node.object, nativeFiles)
        ) {
          context.report({ node, messageId: 'capability' });
        }
      },
      VariableDeclarator(node) {
        inspectPattern(node.id, node.init);
      },
      AssignmentExpression(node) {
        inspectPattern(node.left, node.right);
      },
    };
  },
};
