import { expect, test } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

// Compile the fixture destinations before timing client-side navigation in the tests.
test.beforeAll(async ({ request }) => {
  expect((await request.get('/en')).ok()).toBe(true);
});
test.beforeAll(async ({ request }) => {
  expect((await request.get('/ko/categories')).ok()).toBe(true);
});
test.beforeAll(async ({ request }) => {
  expect((await request.get('/ko/tags/touch-tag-0')).ok()).toBe(true);
});
test.beforeAll(async ({ request }) => {
  expect((await request.get('/ko/search/product')).ok()).toBe(true);
});

test('lists category services once and separates an empty category', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/en/categories/empty-tools');
  await expect(page.getByText('No services in this category yet', { exact: true })).toBeVisible();

  await page.goto('/ko/categories/productivity');
  await expect(page.getByRole('heading', { level: 1, name: '생산성 도구' })).toBeVisible();
  await expect(page.locator('a[data-source="category"]').first()).toBeVisible();
  // The grid is the only list; there is no separate one-at-a-time picker repeating it.
  await expect(page.getByRole('region', { name: '서비스 한 장씩 둘러보기' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  await page.screenshot({ path: info.outputPath('category-grid.png'), caret: 'initial' });
});

test('finds a later category from the Korean home directory link', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko');
  const more = page
    .getByRole('link', { name: '카테고리 전체 보기', exact: true })
    .and(page.locator('a[href="/ko/categories"]'));
  await expect(more).toBeVisible();
  await more.press('Enter');
  await expect(page).toHaveURL('/ko/categories');
  const search = page.getByRole('searchbox', { name: '카테고리 검색' });
  // The breadcrumb is also a list; count only the directory entries.
  const entries = page.getByRole('main').locator('ul').getByRole('listitem');
  await expect(entries).toHaveCount(10);
  await expect(entries.first()).toHaveText('디자인 도구');
  await expect(entries.last()).toHaveText('생산성 도구');
  await search.fill('category 10');
  await expect(entries).toHaveCount(1);
  const tenth = page.getByRole('link', { name: '분류 10' });
  await expect(tenth).toHaveAttribute('href', '/ko/categories/directory-10');
  await page.screenshot({ path: info.outputPath('category-directory-ko.png'), caret: 'initial' });
  await tenth.press('Enter');
  await expect(page.getByRole('heading', { name: '분류 10' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test('finds English categories by Korean name and distinguishes an empty search', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/en/categories', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  const entries = page.getByRole('main').locator('ul').getByRole('listitem');
  await expect(entries.first()).toHaveText('Category 10');
  await expect(entries.last()).toHaveText('Productivity tools');
  const englishSearch = page.getByRole('searchbox', { name: 'Search categories' });
  await englishSearch.fill('없는 분류');
  await expect(page.getByRole('main').getByRole('status')).toHaveText('No categories match your search.');
  await englishSearch.fill('분류 10');
  await expect(page.getByRole('link', { name: 'Category 10' })).toHaveAttribute('href', '/en/categories/directory-10');
  await page.screenshot({ path: info.outputPath('category-directory-en.png'), caret: 'initial' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  expect(errors).toEqual([]);
});

test('opens the same canonical tag in both locales and loads additional services', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko/products/figma-e2e');
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  const tag = page.getByRole('link', { name: '생산성', exact: true });
  await expect(tag).toHaveAttribute('href', '/ko/tags/touch-tag-0');
  await page.screenshot({ path: info.outputPath('product-tag-ko.png'), caret: 'initial' });
  await tag.press('Enter');
  const collection = page.getByRole('group', { name: '생산성' });
  const firstService = collection.getByRole('link', { name: /Figma E2E/ });
  await expect(firstService).toHaveCount(1);
  await expect(firstService).toHaveAttribute('href', '/ko/products/figma-e2e?from=tag');
  const more = page.getByRole('button', { name: '서비스 더 불러오기' });
  await more.press('Enter');
  await expect(collection.getByRole('link', { name: /Recent Fixture/ })).toBeVisible();
  await expect(collection.getByRole('link')).toHaveCount(2);
  await expect(more).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('tag-products-ko.png'), caret: 'initial' });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/en/products/figma-e2e');
  await expect(page.getByRole('link', { name: 'Productivity', exact: true })).toHaveAttribute(
    'href',
    '/en/tags/touch-tag-0'
  );
  await page.goto('about:blank');
  await page.goto('/en/tags/tag-alias-fixture');
  await expect(page).toHaveURL('/en/tags/touch-tag-0');
  await expect(page.getByRole('heading', { name: 'Productivity' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('canonical-tag-en.png'), caret: 'initial' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  expect(errors).toEqual([]);
});

test('preserves discovery through product search while the GraphQL API is on the previous schema', async ({
  page,
  request,
}) => {
  const scenarioURL = 'http://127.0.0.1:16470/home-scenario';
  try {
    expect((await request.post(`${scenarioURL}/discovery-legacy`)).status()).toBe(204);
    await page.goto('/ko/categories', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL('/ko/search/product');
    await page.goto('/en/tags/touch-tag-0', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL('/en/search/product');
  } finally {
    expect((await request.post(`${scenarioURL}/count-positive`)).status()).toBe(204);
  }
});
