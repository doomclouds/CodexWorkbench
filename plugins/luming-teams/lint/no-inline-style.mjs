const typeWrappers = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression']);
const styleProperty =
  'ObjectExpression > Property:matches([computed=false][key.name="style"], [key.value="style"])';

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: { inlineStyle: 'Use the Teams design tokens in a stylesheet.' },
  },
  create(context) {
    function report(node) {
      context.report({ node, messageId: 'inlineStyle' });
    }

    return {
      'JSXAttribute[name.name="style"]': report,
      [styleProperty](node) {
        let object = node.parent;
        while (typeWrappers.has(object.parent.type)) {
          object = object.parent;
        }
        if (object.parent.type === 'JSXSpreadAttribute') {
          report(node);
        }
      },
    };
  },
};
