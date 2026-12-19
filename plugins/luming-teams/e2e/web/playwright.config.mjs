import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { teamsVersion } from '../../src/contracts/version.ts';

const runName = process.env.LUMING_E2E_RUN ?? `teams-${Date.now()}`;
if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/u.test(runName)) {
  throw new Error('Invalid LUMING_E2E_RUN');
}

const run = fileURLToPath(
  new URL(`../../../../artifacts/luming-teams/v${teamsVersion}/e2e/${runName}/`, import.meta.url),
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
  projects: [{ name: 'teams' }],
  retries: 0,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
});
