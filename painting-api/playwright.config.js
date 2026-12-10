import { defineConfig } from '@playwright/test';

// Starts the API (which also serves the front-end pages) before the end-to-end tests run.
// If a server is already running on port 3000, Playwright reuses it.
// CHROMIUM_PATH is optional: set it to use a Chromium you already have installed.
export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: 'http://localhost:3000',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000/api/paintings',
    reuseExistingServer: true,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
