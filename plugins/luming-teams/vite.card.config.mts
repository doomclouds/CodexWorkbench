import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const app = mode === 'admin' ? 'admin' : 'card';

  return {
    plugins: [viteSingleFile()],
    build: {
      outDir: 'dist/' + app,
      emptyOutDir: true,
      rolldownOptions: { input: app + '.html' },
    },
    oxc: { jsx: { runtime: 'automatic' } },
  };
});
