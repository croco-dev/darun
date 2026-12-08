import { expect, test } from '@playwright/test';

const candidate = (slug: string, name: string) => ({
  cursor: `cursor-${slug}`,
  node: { slug, name, summary: `Summary for ${name}` },
});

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

test('discovers distinct public services, retries the same step and starts a new search', async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const first = candidate('paper', 'Paper');
  const unpublished = candidate('drafting', 'Drafting');
  const second = candidate('notepad', 'Notepad');
  const third = candidate('calendar', 'Calendar');
  const publicServices = [first, unpublished, second, third];
  const requested: Array<string | undefined> = [];
  let failNext = false;
  await page.route('http://127.0.0.1:16470/graphql', async route => {
    const payload = route.request().postDataJSON();
    if (payload?.operationName !== 'CategoryDiscoveryCandidate') return route.continue();
    const after: string | undefined = payload.variables.after;
    requested.push(after);
    const index = after ? publicServices.findIndex(service => service.cursor === after) + 1 : 0;
    const next = publicServices[index];
    const json = failNext
      ? { errors: [{ message: 'Fixture category temporarily unavailable' }] }
      : { data: { productsByCategory: { edges: next ? [next] : [] } } };
    failNext = false;
    await route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' } });
  });

  const categoryPath = '/ko/categories/productivity';
  const serverResponse = await request.get(categoryPath);
  expect(serverResponse.ok()).toBe(true);
  const serverButtonDisabled = await page.evaluate(
    html => {
      const document = new DOMParser().parseFromString(html, 'text/html');
      return Array.from(document.querySelectorAll('button')).find(
        button => button.textContent?.trim() === '첫 후보 보기'
      )?.disabled;
    },
    await serverResponse.text()
  );
  expect(serverButtonDisabled).toBe(true);

  await page.goto(categoryPath);
  const discovery = page.getByRole('region', { name: '서비스 한 장씩 둘러보기' });
  const start = discovery.getByRole('button', { name: '첫 후보 보기' });
  await expect(start).toBeEnabled();
  expect(requested).toEqual([]);
  await start.press('Enter');

  const assertCandidate = async (service: ReturnType<typeof candidate>) => {
    await expect(discovery.getByRole('link')).toHaveText(service.node.name);
    await expect(discovery.getByRole('link')).toHaveAttribute(
      'href',
      `/ko/products/${service.node.slug}?from=category`
    );
    await expect(discovery.getByText(service.node.summary)).toBeVisible();
  };
  await assertCandidate(first);
  await page.screenshot({ path: info.outputPath('category-first-service.png'), caret: 'initial' });
  publicServices.splice(1, 1);
  failNext = true;
  await discovery.getByRole('button', { name: '이미 알아요' }).press('Enter');
  await expect(discovery.getByRole('alert')).toHaveText('후보를 불러오지 못했습니다.');
  await assertCandidate(first);
  const retry = discovery.getByRole('button', { name: '다시 시도' });
  await expect(retry).toBeFocused();
  await page.screenshot({ path: info.outputPath('category-retry.png'), caret: 'initial' });
  await retry.press('Enter');
  await assertCandidate(second);
  const next = discovery.getByRole('button', { name: '다음 후보' });
  await next.press('Enter');
  await assertCandidate(third);
  await next.press('Enter');
  await expect(discovery.getByRole('status')).toHaveText('이 카테고리의 후보를 모두 봤습니다.');
  await expect(discovery.getByRole('link')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('category-complete.png'), caret: 'initial' });
  await discovery.getByRole('button', { name: '처음부터 다시 보기' }).press('Enter');
  await assertCandidate(first);
  expect(requested).toEqual([undefined, first.cursor, first.cursor, second.cursor, third.cursor, undefined]);
  await expect(page.locator('a[data-source="category"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual(['[GraphQL error] Fixture category temporarily unavailable | location=- | path=-']);
});

test('starts independently in another category and separates an empty result from a failure', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const requests: Array<{ slug: string; after?: string; locale: string }> = [];
  const designService = candidate('sketchbook', 'Sketchbook');
  let designServiceIsPublic = true;
  await page.route('http://127.0.0.1:16470/graphql', async route => {
    const payload = route.request().postDataJSON();
    if (payload?.operationName !== 'CategoryDiscoveryCandidate') return route.continue();
    requests.push(payload.variables);
    const { slug, after } = payload.variables;
    const edges = slug === 'productivity' ? [candidate('paper', 'Paper')] : [];
    if (slug === 'design-tools' && designServiceIsPublic && !after) edges.push(designService);
    await route.fulfill({
      json: { data: { productsByCategory: { edges } } },
      headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' },
    });
  });
  await page.goto('/en/categories/empty-tools');
  await expect(page.getByText('No services in this category yet', { exact: true })).toBeVisible();
  const discovery = page.getByRole('region', { name: 'Discover one service at a time' });
  await expect(discovery).toHaveCount(0);

  await page.goto('/en/categories/productivity');
  const start = discovery.getByRole('button', { name: 'Show first service' });
  await expect(start).toBeEnabled();
  await start.press('Enter');
  await expect(discovery.getByRole('link')).toHaveText('Paper');
  await page.screenshot({ path: info.outputPath('category-english-service.png'), caret: 'initial' });
  const documentStartedAt = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL('/en');
  await page.getByRole('link', { name: 'Design tools', exact: true }).click();
  await expect(page).toHaveURL('/en/categories/design-tools');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStartedAt);
  await expect(discovery.getByRole('link')).toHaveCount(0);
  await expect(start).toBeEnabled();
  await start.press('Enter');
  await expect(discovery.getByRole('link')).toHaveText('Sketchbook');
  designServiceIsPublic = false;
  await discovery.getByRole('button', { name: 'Next service' }).press('Enter');
  await expect(discovery.getByRole('status')).toHaveText('You’ve seen all the services in this category.');
  await discovery.getByRole('button', { name: 'Start over' }).press('Enter');
  await expect(discovery.getByRole('status')).toHaveText('There are no public services in this category right now.');
  await expect(discovery.getByRole('alert')).toHaveCount(0);
  await expect(discovery.getByRole('button', { name: 'Start over' })).toBeVisible();
  expect(requests).toEqual([
    { slug: 'productivity', locale: 'en' },
    { slug: 'design-tools', locale: 'en' },
    { slug: 'design-tools', locale: 'en', after: designService.cursor },
    { slug: 'design-tools', locale: 'en' },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  expect(errors).toEqual([]);
  await page.screenshot({ path: info.outputPath('category-empty.png'), caret: 'initial' });
});

test('finds a later category from the Korean home directory link', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko');
  const more = page.getByRole('link', { name: '더 보기', exact: true }).and(page.locator('a[href="/ko/categories"]'));
  await expect(more).toBeVisible();
  await more.press('Enter');
  await expect(page).toHaveURL('/ko/categories');
  const search = page.getByRole('searchbox', { name: '한국어 또는 영어 카테고리 이름으로 찾기' });
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(10);
  await search.fill('category 10');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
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
  const englishSearch = page.getByRole('searchbox', { name: 'Find a category by its Korean or English name' });
  await englishSearch.fill('없는 분류');
  await expect(page.getByRole('status')).toHaveText('No categories match your search.');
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
  const more = page.getByRole('button', { name: '더 보기' });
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
