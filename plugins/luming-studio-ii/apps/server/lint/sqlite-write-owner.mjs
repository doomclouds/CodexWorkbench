import { projectPath, serverRoot } from './project-paths.mjs';

const adapters = 'src/infrastructure/adapters/';
const boardWriters = new Set(['whiteboard', 'catalog', 'board-registration']);
const htmlNoteTables = new Set(['html_note_receipts', 'html_deleted_note_receipts']);
const tableOperations = new Set(['alter', 'drop', 'create']);
const staticTargets = new Set(['catalog', 'html-pages', 'library-placement']);
const sqlToken =
  /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[\w$\ufffd]+|[^\s]/gu;
const unknown = '\ufffd';

function joinSql(prefixes, suffixes) {
  return prefixes.flatMap((prefix) => suffixes.map((suffix) => prefix + suffix));
}

function sqlValues(node, source, depth = 0) {
  if (!node || depth > 24) {
    return [unknown];
  }

  const values = (valueNode) => sqlValues(valueNode, source, depth + 1);
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return [node.value];
  }
  if (node.type === 'ConditionalExpression') {
    return [...new Set([...values(node.consequent), ...values(node.alternate)])];
  }
  if (node.type === 'TemplateLiteral') {
    return node.quasis.reduce(
      (prefixes, part, index) => {
        const preceding = index ? joinSql(prefixes, values(node.expressions[index - 1])) : prefixes;
        return preceding.map((prefix) => prefix + (part.value.cooked ?? unknown));
      },
      [''],
    );
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return joinSql(values(node.left), values(node.right));
  }

  if (node.type === 'Identifier') {
    for (let scope = source.getScope(node); scope; scope = scope.upper) {
      const binding = scope.set.get(node.name);
      if (binding) {
        const [definition] = binding.defs;
        return definition?.parent?.kind === 'const' ? values(definition.node.init) : [unknown];
      }
    }
  }
  return [unknown];
}

function targetOffset(tokens, index) {
  const operation = tokens[index].toLowerCase();
  const next = tokens[index + 1]?.toLowerCase();
  if (operation === 'update') {
    return index + (next === 'or' ? 3 : 1);
  }

  if (operation === 'insert' || operation === 'replace') {
    const into = index + (next === 'or' ? 3 : 1);
    return tokens[into]?.toLowerCase() === 'into' ? into + 1 : undefined;
  }
  if (operation === 'delete' && next === 'from') {
    return index + 2;
  }

  if (tableOperations.has(operation) && next === 'table') {
    const name = index + 2;
    return tokens[name]?.toLowerCase() === 'if' ? name + (operation === 'create' ? 3 : 2) : name;
  }
}

function* writeTargets(sql) {
  const tokens = [...sql.matchAll(sqlToken)]
    .map(([token]) => token)
    .filter((token) => !token.startsWith('--') && !token.startsWith('/*'));

  for (const [index] of tokens.entries()) {
    const offset = targetOffset(tokens, index);
    if (offset === undefined) {
      continue;
    }

    const target = tokens[tokens[offset + 1] === '.' ? offset + 2 : offset];
    if (target) {
      yield target.replace(/^["'`\[]|["'`\]]$/gu, '').toLowerCase();
    }
  }
}

function ownsTable(adapter, table) {
  if (table === 'html_pages' || table.startsWith('html_page_') || htmlNoteTables.has(table)) {
    return adapter === 'html-pages';
  }

  return table !== 'boards' || boardWriters.has(adapter);
}

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      owner: 'Write to {{table}} through its owning SQLite adapter.',
      target: 'Keep the SQLite write target statically identifiable.',
    },
  },
  create(context) {
    const root = context.settings.studioServerRoot ?? serverRoot;
    const file = projectPath(root, context.physicalFilename);
    if (!file?.startsWith(adapters) && !file?.startsWith('src/bootstrap/')) {
      return {};
    }

    const adapter = file.startsWith(adapters) ? file.slice(adapters.length).split('/')[0] : '';

    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression') {
          return;
        }

        const method = callee.computed ? callee.property.value : callee.property.name;
        if (method !== 'prepare' && method !== 'exec') {
          return;
        }

        const statements = sqlValues(node.arguments[0], context.sourceCode);
        const writeTables = new Set(
          statements.flatMap((statement) => [...writeTargets(statement)]),
        );

        for (const table of writeTables) {
          if (staticTargets.has(adapter) && table.includes(unknown)) {
            context.report({ node: node.arguments[0], messageId: 'target' });
          } else if (!ownsTable(adapter, table)) {
            context.report({ node: node.arguments[0], messageId: 'owner', data: { table } });
          }
        }
      },
    };
  },
};
