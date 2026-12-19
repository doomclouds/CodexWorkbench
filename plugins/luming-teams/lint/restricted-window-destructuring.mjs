function destructuredPattern(identifier) {
  const parent = identifier.parent;
  if (parent.type === 'VariableDeclarator' && parent.init === identifier) {
    return parent.id;
  }
  if (
    ['AssignmentExpression', 'AssignmentPattern'].includes(parent.type) &&
    parent.right === identifier
  ) {
    return parent.left;
  }
}

function propertyName(property) {
  if (property.type !== 'Property') {
    return undefined;
  }
  if (property.key.type === 'Literal') {
    return property.key.value;
  }
  if (!property.computed && property.key.type === 'Identifier') {
    return property.key.name;
  }
}

export default {
  meta: {
    type: 'problem',
    schema: [{ type: 'array', items: { type: 'string' }, uniqueItems: true }],
    messages: { restricted: 'Do not destructure restricted window property {{name}}.' },
  },
  create(context) {
    const restricted = new Set(context.options[0]);

    function checkPattern(pattern) {
      if (pattern?.type !== 'ObjectPattern') {
        return;
      }

      for (const property of pattern.properties) {
        const name = propertyName(property);
        if (restricted.has(name)) {
          context.report({ node: property, messageId: 'restricted', data: { name } });
        }
      }
    }

    return {
      'Program:exit'(node) {
        const windowBinding = context.sourceCode.getScope(node).set.get('window');
        for (const { identifier } of windowBinding?.references ?? []) {
          checkPattern(destructuredPattern(identifier));
        }
      },
    };
  },
};
