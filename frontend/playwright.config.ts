import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 35_000,
  use: {
    viewport: { width: 1280, height: 900 },
    channel: process.env.PLAYWRIGHT_CHROME_CHANNEL,
  },
  outputDir: '.next/playwright-results',
  webServer: {
    command: 'node ./node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000',
    url: 'http://127.0.0.1:3000',
    timeout: 30_000,
  },
});
