import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env.CI,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    // Chrome decodes both the VP9 clips and their H.264 fallbacks.
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'http-server build -a 127.0.0.1 -p 4173 -c-1 -s',
    url: baseURL,
  },
});
