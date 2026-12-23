import { devices, expect, test, type Page } from '@playwright/test';

const productPath = '/ko/products/figma-e2e';

// The auth result only overlaps with hydration in a desktop browser here, so phone emulation would hide a lost press.
const { userAgent, viewport } = devices['Desktop Chrome'];
test.use({ userAgent, viewport, isMobile: false, hasTouch: false, video: 'off' });

const BROWSER_QUERY_DELAY_MS = 2_000;

/** Shows the server-rendered page while its scripts are still downloading, until the returned function is called. */
async function openBeforeScripts(page: Page, path: string) {
  const scripts = Promise.withResolvers<void>();
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    if (route.request().resourceType() === 'script') await scripts.promise;
    if (url.pathname === '/graphql') await new Promise(resolve => setTimeout(resolve, BROWSER_QUERY_DELAY_MS));
    return route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return scripts.resolve;
}

test('switches the language when it is pressed twice before the scripts arrive', async ({ page }) => {
  const releaseScripts = await openBeforeScripts(page, `${productPath}?from=search#detail-content`);
  // The loading screen has its own footer, which is discarded together with any press on it.
  await expect(page.getByTestId('compare-button').first()).toBeVisible();
  await page.getByRole('radio', { name: 'English', exact: true }).dblclick();
  releaseScripts();

  await expect(page).toHaveURL('/en/products/figma-e2e?from=search#detail-content', { timeout: 20_000 });
  await expect(page.getByRole('radio', { name: 'English', exact: true })).toHaveAttribute('aria-checked', 'true');
});

for (const [title, before, after] of [
  ['adds the service', [], ['figma-e2e']],
  ['keeps the service already waiting', ['sketch-e2e'], ['sketch-e2e', 'figma-e2e']],
  ['keeps the service when it was already added', ['figma-e2e'], ['figma-e2e']],
] as const) {
  test(`${title} when compare is pressed twice before the scripts arrive`, async ({ page }) => {
    await page.addInitScript(list => localStorage.setItem('compare-products', JSON.stringify(list)), before);
    const releaseScripts = await openBeforeScripts(page, productPath);
    const add = page.getByTestId('compare-button').first();
    await add.dblclick();
    releaseScripts();

    await expect(add).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('compare-products')!))).toEqual(after);
  });
}
