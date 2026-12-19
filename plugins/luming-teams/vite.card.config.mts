import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: 'dist/card',
    emptyOutDir: true,
    rolldownOptions: { input: 'card.html' },
  },
  oxc: { jsx: { runtime: 'automatic' } },
});
