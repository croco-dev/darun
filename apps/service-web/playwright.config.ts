import { defineConfig, devices } from '@playwright/test';

const isolatedSmoke = process.env.ISOLATED_SMOKE === '1';

export default defineConfig({
  globalSetup: isolatedSmoke ? './tests/smoke.global-setup.ts' : undefined,
  testDir: './tests',
  testIgnore: [
    'native-touch-scroll.spec.ts',
    'external-logos.spec.ts',
    'home-product-count.spec.ts',
    'action-discovery.spec.ts',
    'compare-table.spec.ts',
    'product-photo-zoom.spec.ts',
    'product-section-retry.spec.ts',
    'discontinuation-notice.spec.ts',
    'early-press.spec.ts',
    'history-transition.spec.ts',
    'server-content.spec.ts',
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    ...(isolatedSmoke
      ? [
          {
            command: 'pnpm exec tsx tests/helpers/smoke-sentry-server.ts',
            url: 'http://127.0.0.1:16490/health',
            reuseExistingServer: false,
          },
          {
            command: 'pnpm --filter graphql-api dev > ../../smoke-artifacts/graphql.log 2>&1',
            url: 'http://127.0.0.1:4000/graphql?query=%7B__typename%7D',
            reuseExistingServer: false,
            timeout: 120000,
          },
        ]
      : []),
    {
      command: isolatedSmoke
        ? 'pnpm --filter service-web dev > ../../smoke-artifacts/web.log 2>&1'
        : 'pnpm --filter service-web dev',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      env: isolatedSmoke ? { _SENTRY_TUNNEL_DESTINATION_OVERRIDE: 'http://127.0.0.1:16490/monitoring' } : undefined,
    },
  ],
});
