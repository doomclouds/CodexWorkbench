import { projectPath, serverRoot } from './project-paths.mjs';

const adapters = 'src/infrastructure/adapters/';
const boardWriters = new Set(['whiteboard', 'catalog', 'board-registration']);
const htmlNoteTables = new Set(['html_note_receipts', 'html_deleted_note_receipts']);
const catalogFolderLifecycleTables = new Set([
  'catalog_folder_batches',
  'catalog_folder_batch_origins',
  'catalog_folder_batch_folders',
  'catalog_folder_batch_works',
  'catalog_folder_batch_work_origins',
  'catalog_folder_purge_receipts',
  'catalog_folder_lift_destinations',
  'catalog_purged_folders',
]);
const documentMetadataReaders = new Set(['catalog', 'library-placement']);
const workbookMetadataReaders = new Set(['catalog', 'library-placement']);
const tableOperations = new Set(['alter', 'drop', 'create']);
const staticTargets = new Set([
  'catalog',
  'html-pages',
  'library-placement',
  'workbooks',
  'documents',
]);
const sqlToken =
  /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[\w$\ufffd]+|[^\s]/gu;
const unknown = '\ufffd';

function joinSql(prefixes, suffixes) {
  return prefixes.flatMap((prefix) => suffixes.map((suffix) => prefix + suffix));
}

function localBinding(node, source) {
  for (let scope = source.getScope(node); scope; scope = scope.upper) {
    const binding = scope.set.get(node.name);
    if (binding) {
      return binding;
    }
  }
}

function staticReturn(callee, source) {
  const binding = localBinding(callee, source);
  const definition = binding?.defs[0];
  if (definition?.type === 'FunctionName' && binding.references.some((ref) => ref.isWrite())) {
    return;
  }

  const fn = definition?.parent?.kind === 'const' ? definition.node.init : definition?.node;
  const isFunction = [
    'ArrowFunctionExpression',
    'FunctionDeclaration',
    'FunctionExpression',
  ].includes(fn?.type);

  if (!isFunction || fn.async || fn.generator) {
    return;
  }
  if (fn.params.length !== 0) {
    return;
  }
  if (fn.body.type !== 'BlockStatement') {
    return fn.body;
  }

  const [statement] = fn.body.body;
  if (fn.body.body.length === 1 && statement.type === 'ReturnStatement') {
    return statement.argument;
  }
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
    const definition = localBinding(node, source)?.defs[0];
    return definition?.parent?.kind === 'const' ? values(definition.node.init) : [unknown];
  }
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    !node.arguments.length
  ) {
    return values(staticReturn(node.callee, source));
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

function statementTokens(sql) {
  return [...sql.matchAll(sqlToken)]
    .map(([token]) => token)
    .filter((token) => !token.startsWith('--') && !token.startsWith('/*'));
}

function tableName(tokens, offset) {
  return tokens[tokens[offset + 1] === '.' ? offset + 2 : offset]
    ?.replace(/^["'`\[]|["'`\]]$/gu, '')
    .toLowerCase();
}

function* writeTargets(tokens) {
  for (const [index] of tokens.entries()) {
    const offset = targetOffset(tokens, index);
    if (offset === undefined) {
      continue;
    }

    const target = tableName(tokens, offset);
    if (target) {
      yield target;
    }
  }
}

function* standaloneReads(tokens, tableNamePattern) {
  for (const [index, token] of tokens.entries()) {
    const keyword = token.toLowerCase();
    if (keyword !== 'from' && keyword !== 'join') {
      continue;
    }
    if (tokens[index - 1]?.toLowerCase() === 'delete') {
      continue;
    }

    const target = tableName(tokens, index + 1);
    if (target && tableNamePattern.test(target)) {
      yield target;
    }
  }
}

function ownsTable(adapter, table) {
  if (table === 'html_pages' || table.startsWith('html_page_') || htmlNoteTables.has(table)) {
    return adapter === 'html-pages';
  }
  if (table === 'workbooks' || table.startsWith('workbook_')) {
    return adapter === 'workbooks';
  }
  if (table === 'documents' || table.startsWith('document_')) {
    return adapter === 'documents';
  }
  if (catalogFolderLifecycleTables.has(table)) {
    return adapter === 'catalog';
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
      documentRead: 'Read {{table}} through the owning document SQLite adapter.',
      workbookRead: 'Read {{table}} through the owning workbook SQLite adapter.',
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

        const statements = sqlValues(node.arguments[0], context.sourceCode).map(statementTokens);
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
        const readers = [
          ['workbooks', /^(?:workbooks$|workbook_)/u, workbookMetadataReaders, 'workbookRead'],
          ['documents', /^(?:documents$|document_)/u, documentMetadataReaders, 'documentRead'],
        ];

        for (const [owner, pattern, metadataReaders, messageId] of readers) {
          if (adapter === owner) {
            continue;
          }

          const privateReads = new Set(
            statements.flatMap((statement) => [...standaloneReads(statement, pattern)]),
          );

          for (const table of privateReads) {
            if (table !== owner || !metadataReaders.has(adapter)) {
              context.report({ node: node.arguments[0], messageId, data: { table } });
            }
          }
        }
      },
    };
  },
};
