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

test('returns to the expanded list at the opened service, and starts over on a new visit', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
  await page.goto('/ko/recent', { waitUntil: 'domcontentloaded' });
  const last = page.getByRole('link', { name: 'Archive service 18' });
  await expect(async () => {
    if (!(await last.isVisible())) await page.getByRole('button', { name: '이전 서비스 더 불러오기' }).click();
    await expect(last).toBeVisible({ timeout: 2_000 });
  }).toPass();

  await last.click();
  await expect(page).toHaveURL(/\/ko\/products\/archive-18/);
  await page.goBack();
  await expect(page).toHaveURL('/ko/recent');
  await expect(last).toBeInViewport();

  await page.getByRole('link', { name: '홈' }).first().click();
  await expect(page).toHaveURL(/\/ko\/?$/, { timeout: 30_000 });
  await page.locator('a[href$="/recent"]').first().click();
  await expect(page).toHaveURL('/ko/recent');
  await expect(page.getByRole('link', { name: 'Archive service 16' })).toBeVisible();
  await expect(last).toHaveCount(0);
});
