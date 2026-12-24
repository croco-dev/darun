import { expect, test } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, video: 'off' });

test('moves back and forward between documents without an uncaught error', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
  const korean = '/ko/products/figma-e2e';
  const english = '/en/products/figma-e2e';
  await page.goto(korean, { waitUntil: 'domcontentloaded' });
  await page.goto(english, { waitUntil: 'domcontentloaded' });

  for (let round = 0; round < 3; round += 1) {
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(korean);
    await expect(page.getByTestId('compare-button').first()).toBeVisible();
    await page.evaluate(() => history.forward());
    await expect(page).toHaveURL(english);
    await expect(page.getByTestId('compare-button').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
