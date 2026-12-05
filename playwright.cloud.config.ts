import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/cloud-ui',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5174', channel: 'chrome', trace: 'retain-on-failure', actionTimeout: 15_000 },
  projects: [{ name: 'cloud-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev:web -- --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_GAME_BACKEND: 'supabase', VITE_SUPABASE_URL: 'https://wni-tests.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_browser_tests_only', VITE_GAME_GATEWAY_URL: process.env.VITE_GAME_GATEWAY_URL || '' },
  },
});
