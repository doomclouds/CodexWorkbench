import babelParser from '@babel/eslint-parser';
import stylistic from '@stylistic/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';
import studio from '../../tooling/studio-lint/script-plugin.mjs';
import { errorHandlingSyntax, scriptRules } from '../../tooling/studio-lint/script-rules.mjs';
import dependencies from './lint/dependencies.mjs';
import restrictedWindowDestructuring from './lint/restricted-window-destructuring.mjs';

const scripts = '**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}';
const indirect = [
  {
    selector:
      ':matches(ImportExpression, CallExpression[callee.type="Import"], TSImportEqualsDeclaration, TSImportType, MetaProperty[meta.name="import"])',
    message: 'Use a static ESM import so the Teams layer can be checked.',
  },
];
const restricted = [
  'require',
  'module',
  'exports',
  'process',
  'global',
  'globalThis',
  'self',
  'fetch',
  'WebSocket',
  'XMLHttpRequest',
  'EventSource',
  'Worker',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'navigator',
  'postMessage',
  'console',
];

export default [
  { ignores: ['dist/**', 'runtime/**'] },
  {
    files: [scripts],
    plugins: { studio, '@stylistic': stylistic },
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          babelrc: false,
          configFile: false,
          parserOpts: { plugins: ['typescript'] },
        },
      },
    },
    linterOptions: { noInlineConfig: true },
    rules: scriptRules,
  },
  {
    files: ['**/*.{jsx,tsx}'],
    ...reactHooks.configs.flat.recommended,
    languageOptions: {
      parserOptions: { babelOptions: { parserOpts: { plugins: ['typescript', 'jsx'] } } },
    },
  },
  {
    files: ['src/' + scripts],
    plugins: {
      teams: {
        rules: { dependencies, 'restricted-window-destructuring': restrictedWindowDestructuring },
      },
    },
    rules: {
      'teams/dependencies': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': ['error', ...errorHandlingSyntax, ...indirect],
      'no-restricted-globals': [
        'error',
        { globals: [...restricted, 'openai', 'window', 'document'], checkGlobalObject: true },
      ],
    },
  },
  {
    files: ['src/app/admin/**/*.{jsx,tsx}', 'src/app/card/**/*.{jsx,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...errorHandlingSyntax,
        ...indirect,
        {
          selector: 'JSXAttribute[name.name="style"]',
          message: 'Use the Teams design tokens in a stylesheet.',
        },
        {
          selector:
            'JSXSpreadAttribute > ObjectExpression > Property:matches([computed=false][key.name="style"], [key.value="style"])',
          message: 'Use the Teams design tokens in a stylesheet.',
        },
        {
          selector: 'JSXOpeningElement[name.name=/^(input|select|textarea)$/]',
          message: 'Use the shared Teams form controls.',
        },
      ],
    },
  },
  {
    files: ['src/bridge/' + scripts],
    languageOptions: { globals: { window: 'readonly' } },
    rules: {
      'no-restricted-globals': ['error', { globals: restricted, checkGlobalObject: true }],
      'teams/restricted-window-destructuring': ['error', restricted],
    },
  },
];
