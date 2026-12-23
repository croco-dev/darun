import { devices, expect, test, type Page } from '@playwright/test';

// The auth result only overlaps with hydration in a desktop browser here, so phone emulation would hide a regression.
const { userAgent, viewport } = devices['Desktop Chrome'];
test.use({ userAgent, viewport, isMobile: false, hasTouch: false, video: 'off' });

const BROWSER_QUERY_DELAY_MS = 2_000;

async function countRemovals(page: Page, selector: string) {
  await page.addInitScript(target => {
    const state = window as Window & { contentRemovals?: number };
    state.contentRemovals = 0;
    let shown = false;
    new MutationObserver(() => {
      const isShown = document.querySelector(target) !== null;
      if (shown && !isShown) state.contentRemovals! += 1;
      shown = isShown;
    }).observe(document, { childList: true, subtree: true });
  }, selector);
  return () => page.evaluate(() => (window as Window & { contentRemovals?: number }).contentRemovals);
}

async function delayBrowserQueries(page: Page, isDelayed: (operationName: string) => boolean) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    if (url.pathname === '/graphql' && isDelayed(route.request().postDataJSON()?.operationName)) {
      await new Promise(resolve => setTimeout(resolve, BROWSER_QUERY_DELAY_MS));
    }
    return route.continue();
  });
}

test('keeps the server-rendered product on screen while the browser loads its own data', async ({ page }) => {
  await delayBrowserQueries(page, () => true);
  const removals = await countRemovals(page, '[data-testid="compare-button"]');
  await page.goto('/ko/products/figma-e2e', { waitUntil: 'commit' });
  const add = page.getByTestId('compare-button').first();
  await expect(add).toBeVisible();
  // Pressing anything earlier would change the order in which React hydrates the page.
  await page.waitForLoadState('networkidle');
  await add.click();
  await expect(add).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  expect(await removals()).toBe(0);
});

test('keeps the server-rendered search results on screen when the closure notices load first', async ({ page }) => {
  await delayBrowserQueries(page, operationName => operationName === 'SearchProductsOnSearchProductList');
  const removals = await countRemovals(page, 'main [role="group"] a[href*="from=search"]');
  await page.goto('/ko/search/product?query=search-match-fixture', { waitUntil: 'commit' });
  await expect(page.locator('main [role="group"] a[href*="from=search"]').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  const screens = page.getByRole('button', { name: '화면으로 보기' });
  await screens.click();
  await expect(screens).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  expect(await removals()).toBe(0);
});
