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

test('discovers distinct public services, retries the same step and starts a new search', async ({ page }, info) => {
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

  await page.goto('/ko/categories/productivity');
  const discovery = page.getByRole('region', { name: '서비스 한 장씩 둘러보기' });
  const start = discovery.getByRole('button', { name: '첫 후보 보기' });
  await expect(start).toBeVisible();
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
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
  await page.screenshot({ path: info.outputPath('category-first-service.png') });
  publicServices.splice(1, 1);
  failNext = true;
  await discovery.getByRole('button', { name: '이미 알아요' }).press('Enter');
  await expect(discovery.getByRole('alert')).toHaveText('후보를 불러오지 못했습니다.');
  await assertCandidate(first);
  const retry = discovery.getByRole('button', { name: '다시 시도' });
  await expect(retry).toBeFocused();
  await page.screenshot({ path: info.outputPath('category-retry.png') });
  await retry.press('Enter');
  await assertCandidate(second);
  const next = discovery.getByRole('button', { name: '다음 후보' });
  await next.press('Enter');
  await assertCandidate(third);
  await next.press('Enter');
  await expect(discovery.getByRole('status')).toHaveText('이 카테고리의 후보를 모두 봤습니다.');
  await expect(discovery.getByRole('link')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('category-complete.png') });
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
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  await discovery.getByRole('button', { name: 'Show first service' }).press('Enter');
  await expect(discovery.getByRole('link')).toHaveText('Paper');
  await page.screenshot({ path: info.outputPath('category-english-service.png') });
  const documentStartedAt = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL('/en');
  await page.getByRole('link', { name: 'Design tools', exact: true }).click();
  await expect(page).toHaveURL('/en/categories/design-tools');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStartedAt);
  await expect(discovery.getByRole('link')).toHaveCount(0);
  await discovery.getByRole('button', { name: 'Show first service' }).press('Enter');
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
  await page.screenshot({ path: info.outputPath('category-empty.png') });
});
