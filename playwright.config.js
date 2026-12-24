import { defineConfig, devices } from '@playwright/test';

// E2E_URL tests a site that is already online. E2E_PORT and E2E_DIST let a second build be tested at the same time.
const online = process.env.E2E_URL;
const port = process.env.E2E_PORT ?? 4173;
const dist = process.env.E2E_DIST ?? 'dist';
// Locally, use the Edge or Chrome that is already installed instead of downloading a browser.
const channel = process.env.CI ? undefined : (process.env.BROWSER_CHANNEL ?? 'msedge');
const wide = { viewport: { width: 1366, height: 768 } };

// Tests run against the production build, so `npm run build` first. That also covers the service worker.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 }, // drawing the first page takes a while on a busy machine
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: online ?? `http://localhost:${port}`,
    actionTimeout: 8_000, // a missing button should fail fast, not wait out the whole test
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...wide, channel } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel } },
    // These two need `npx playwright install firefox webkit` once. WebKit is the engine of Safari.
    { name: 'firefox', use: { ...wide, browserName: 'firefox' } },
    { name: 'safari', use: { ...wide, browserName: 'webkit' } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
  ],
  webServer: online ? undefined : {
    command: `npm run preview -- --port ${port} --strictPort --outDir "${dist}"`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
