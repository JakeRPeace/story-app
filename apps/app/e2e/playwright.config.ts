import { defineConfig } from '@playwright/test';
import { hostedOffBaseURL, hostedOnBaseURL, localBaseURL, hostedOffPort, hostedOnPort, localPort } from './ports';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.{ts,js}',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['list'], ['json', { outputFile: '../playwright-report/results.json' }], ['html', { outputFolder: '../playwright-report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  outputDir: '../test-results',
  use: {
    baseURL: hostedOnBaseURL,
    browserName: 'chromium',
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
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
      url: localBaseURL,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      cwd: '..',
      command: `node e2e/scripts/serve-web.mjs hosted-on ${hostedOnPort}`,
      url: hostedOnBaseURL,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      cwd: '..',
      command: `node e2e/scripts/serve-web.mjs hosted-off ${hostedOffPort}`,
      url: hostedOffBaseURL,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
