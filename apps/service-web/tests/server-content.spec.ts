import { devices, expect, test } from '@playwright/test';

// The auth result only overlaps with hydration in a desktop browser here, so phone emulation would hide a regression.
const { userAgent, viewport } = devices['Desktop Chrome'];
test.use({ userAgent, viewport, isMobile: false, hasTouch: false, video: 'off' });

const BROWSER_QUERY_DELAY_MS = 2_000;

test('keeps the server-rendered product on screen while the browser loads its own data', async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    if (url.pathname === '/graphql') await new Promise(resolve => setTimeout(resolve, BROWSER_QUERY_DELAY_MS));
    return route.continue();
  });
  await page.addInitScript(() => {
    const state = window as Window & { contentRemovals?: number };
    state.contentRemovals = 0;
    let shown = false;
    new MutationObserver(() => {
      const isShown = document.querySelector('[data-testid="compare-button"]') !== null;
      if (shown && !isShown) state.contentRemovals! += 1;
      shown = isShown;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/ko/products/figma-e2e', { waitUntil: 'commit' });
  const add = page.getByTestId('compare-button').first();
  await expect(add).toBeVisible();
  // Pressing anything earlier would change the order in which React hydrates the page.
  await page.waitForLoadState('networkidle');
  await add.click();
  await expect(add).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  expect(await page.evaluate(() => (window as Window & { contentRemovals?: number }).contentRemovals)).toBe(0);
});
