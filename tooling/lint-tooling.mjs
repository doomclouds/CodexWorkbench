import { execFileSync } from 'node:child_process';
import { glob } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import babelParser from '@babel/eslint-parser';
import stylistic from '@stylistic/eslint-plugin';
import { ESLint } from 'eslint';
import studio from './studio-lint/script-plugin.mjs';
import { scriptRules } from './studio-lint/script-rules.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const extensions = '{ts,tsx,mts,cts,js,jsx,mjs,cjs}';
const scriptPattern = 'tooling/**/*.' + extensions;
const config = [
  {
    files: [scriptPattern],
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
    rules: {
      ...scriptRules,
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', caughtErrors: 'all', ignoreRestSiblings: true },
      ],
    },
  },
  {
    files: ['tooling/**/*.test.' + extensions],
    rules: { 'max-nested-callbacks': ['error', 5] },
  },
  {
    files: ['tooling/**/*.{tsx,jsx}'],
    languageOptions: {
      parserOptions: { babelOptions: { parserOpts: { plugins: ['typescript', 'jsx'] } } },
    },
  },
];

export async function lintTooling() {
  const options = { cwd: repository, stdio: 'inherit' };
  execFileSync(process.execPath, ['tooling/studio-lint/check-markup.mjs', 'tooling'], options);

  const eslint = new ESLint({ cwd: repository, overrideConfigFile: true, overrideConfig: config });
  const scripts = await Array.fromAsync(
    glob(scriptPattern, { cwd: repository, exclude: ['**/node_modules/**'] }),
  );
  const results = await eslint.lintFiles(scripts.sort());
  const formatter = await eslint.loadFormatter('stylish');
  const report = await formatter.format(results);
  if (report) {
    process.stdout.write(report);
  }
  if (results.some((result) => result.errorCount || result.warningCount)) {
    throw new Error(
      'Repository tooling lint failed. Resolve all errors and warnings before building.',
    );
  }

  const manifest = require.resolve('oxfmt/package.json');
  const executable = join(dirname(manifest), require(manifest).bin.oxfmt);
  execFileSync(
    process.execPath,
    [executable, '--check', '--config', 'tooling/.oxfmtrc.json', ...scripts],
    options,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await lintTooling();
}
