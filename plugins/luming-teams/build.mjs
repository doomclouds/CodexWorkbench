import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const html = await readFile(new URL('./dist/card/card.html', import.meta.url), 'utf8');
const admin = await readFile(new URL('./dist/admin/admin.html', import.meta.url), 'utf8');

await build({
  entryPoints: ['src/bootstrap/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
  },
  define: { CARD_HTML: JSON.stringify(html), ADMIN_HTML: JSON.stringify(admin) },
  outfile: 'runtime/server.mjs',
});
