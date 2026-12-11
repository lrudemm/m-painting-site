import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// The end-to-end tests run their own server on port 3100, with a temporary database and test admin account.
// This keeps them away from your real paintings.db and from any server you run on port 3000.
// CHROMIUM_PATH is optional: set it to use a Chromium you already have installed.
const E2E_PORT = 3100;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: {
    command: 'npm start',
    url: `http://localhost:${E2E_PORT}/api/paintings`,
    reuseExistingServer: false,
    env: {
      PORT: String(E2E_PORT),
      DB_PATH: path.join(os.tmpdir(), `painting-e2e-${process.pid}.db`),
      NODE_ENV: 'development',
      SESSION_SECRET: 'e2e-only-secret-that-is-long-enough',
      ADMIN_EMAIL: 'admin@test.local',
      ADMIN_PASSWORD: 'e2e-admin-pass',
      ADMIN_NAME: 'Test Admin',
    },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
