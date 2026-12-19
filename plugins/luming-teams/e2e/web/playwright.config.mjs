import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const run = fileURLToPath(
  new URL('../../../../artifacts/luming-teams/v0.0.0/e2e/card/run/', import.meta.url),
);

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.mjs',
  outputDir: join(run, 'evidence'),
  reporter: [
    ['list'],
    ['json', { outputFile: join(run, 'results.json') }],
    ['html', { outputFolder: join(run, 'playwright'), open: 'never' }],
  ],
  use: {
    browserName: 'chromium',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce',
    viewport: { width: 1000, height: 700 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'card' }],
  retries: 0,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
});
