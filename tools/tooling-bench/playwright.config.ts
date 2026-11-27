import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:4173', browserName: 'chromium' },
  webServer: { command: 'node e2e/app/server.mjs', url: 'http://localhost:4173/console', reuseExistingServer: false },
  reporter: 'list',
});
