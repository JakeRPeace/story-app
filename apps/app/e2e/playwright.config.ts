import { defineConfig } from '@playwright/test';

const localPort = Number(process.env.E2E_LOCAL_PORT || 4391);
const hostedOnPort = Number(process.env.E2E_HOSTED_ON_PORT || 4392);
const hostedOffPort = Number(process.env.E2E_HOSTED_OFF_PORT || 4393);

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  outputDir: '../test-results',
  use: {
    baseURL: `http://127.0.0.1:${hostedOnPort}`,
    browserName: 'chromium',
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'phone-390', use: { viewport: { width: 390, height: 844 } } },
    { name: 'phone-430', grep: /@layout/, use: { viewport: { width: 430, height: 932 } } },
    { name: 'landscape-844', grep: /@layout/, use: { viewport: { width: 844, height: 390 } } },
  ],
  webServer: [
    {
      cwd: '..',
      command: `node e2e/scripts/serve-web.mjs local ${localPort}`,
      url: `http://127.0.0.1:${localPort}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      cwd: '..',
      command: `node e2e/scripts/serve-web.mjs hosted-on ${hostedOnPort}`,
      url: `http://127.0.0.1:${hostedOnPort}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      cwd: '..',
      command: `node e2e/scripts/serve-web.mjs hosted-off ${hostedOffPort}`,
      url: `http://127.0.0.1:${hostedOffPort}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
