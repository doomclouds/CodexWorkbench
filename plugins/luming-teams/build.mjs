import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const resolveFromPlugin = createRequire(import.meta.url);

function installedPackage(name, resolver = resolveFromPlugin, entry = name) {
  let directory = dirname(resolver.resolve(entry));
  for (;;) {
    const manifest = join(directory, 'package.json');
    if (existsSync(manifest)) {
      const metadata = JSON.parse(readFileSync(manifest, 'utf8'));
      if (metadata.name === name) {
        return { directory, name, version: metadata.version };
      }
    }
    const parent = dirname(directory);
    if (parent === directory) {
      throw new Error('Missing package metadata for ' + name);
    }

    directory = parent;
  }
}

function dependency(owner, name) {
  return installedPackage(name, createRequire(join(owner.directory, 'package.json')));
}

function licenseText(owner, filename = 'LICENSE') {
  return readFileSync(join(owner.directory, filename), 'utf8').replaceAll('\r\n', '\n').trimEnd();
}

function thirdPartyNotices() {
  const mcp = installedPackage(
    '@modelcontextprotocol/sdk',
    resolveFromPlugin,
    '@modelcontextprotocol/sdk/server/mcp.js',
  );
  const ajv = dependency(mcp, 'ajv');
  const reactDom = installedPackage('react-dom');
  const vite = installedPackage('vite');
  const rolldown = dependency(vite, 'rolldown');
  const esbuild = installedPackage('esbuild');
  const runtimePackages = [
    installedPackage('@agentclientprotocol/sdk'),
    mcp,
    installedPackage('@modelcontextprotocol/ext-apps'),
    ajv,
    dependency(mcp, 'ajv-formats'),
    dependency(ajv, 'fast-deep-equal'),
    dependency(ajv, 'fast-uri'),
    dependency(ajv, 'json-schema-traverse'),
    installedPackage('zod'),
    dependency(mcp, 'zod-to-json-schema'),
    installedPackage('react'),
    reactDom,
    dependency(reactDom, 'scheduler'),
    installedPackage('lucide-react'),
    installedPackage('entities'),
  ];
  const notices = new Map();

  function add(owner, text) {
    const labels = notices.get(text) ?? [];
    labels.push(owner.name + ' ' + owner.version);
    notices.set(text, labels);
  }

  for (const owner of runtimePackages) {
    add(owner, licenseText(owner));
  }
  const marked = installedPackage('marked');
  add(marked, licenseText(marked, 'LICENSE.md'));
  add(
    vite,
    licenseText(vite, 'LICENSE.md').split('\n# Licenses of bundled dependencies')[0].trimEnd(),
  );
  add(rolldown, licenseText(rolldown) + '\n\n' + licenseText(rolldown, 'THIRD-PARTY-LICENSE'));
  add(esbuild, licenseText(esbuild, 'LICENSE.md'));

  const sections = [...notices].map(([text, labels]) => labels.join(', ') + '\n\n' + text);
  const text = ['Luming Teams - Third-party runtime notices', ...sections].join(
    '\n\n' + '='.repeat(72) + '\n\n',
  );

  return '/*\n' + text.replaceAll('*/', '* /') + '\n*/';
}

const html = await readFile(new URL('./dist/card/card.html', import.meta.url), 'utf8');
const admin = await readFile(new URL('./dist/admin/admin.html', import.meta.url), 'utf8');
const icon = await readFile(new URL('./assets/icon64.png', import.meta.url), 'base64');

await build({
  entryPoints: ['src/bootstrap/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url),RUNTIME_DIRECTORY=import.meta.dirname;",
  },
  footer: { js: thirdPartyNotices() },
  define: {
    CARD_HTML: JSON.stringify(html),
    ADMIN_HTML: JSON.stringify(admin),
    TEAM_ICON_SRC: JSON.stringify('data:image/png;base64,' + icon),
  },
  outfile: 'runtime/server.mjs',
});

await build({
  entryPoints: {
    'dsh-launch': 'src/providers/deepseek-harness/secure-launch.ts',
    'import-credential': 'src/bootstrap/import-credential.ts',
  },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  outExtension: { '.js': '.mjs' },
  outdir: 'runtime',
});
