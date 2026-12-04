import { expect, test } from '@playwright/test';

const scenarioURL = 'http://127.0.0.1:16470/home-scenario';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

test.beforeAll(async ({ request }) => {
  // Warm up the destination routes before asserting navigation from the home page.
  const responses = await Promise.all([
    request.get('/ko/search/product?query=%EB%85%B8%EC%85%98'),
    request.get('/ko/categories/productivity'),
  ]);
  for (const response of responses) expect(response.ok()).toBe(true);
  expect((await request.get('/ko/recent')).ok()).toBe(true);
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

for (const [locale, width, headline, keyword, category, searchHeading] of [
  ['ko', 390, '다른 서비스를 발견하세요', '노션', '생산성 도구', '‘노션’ 검색 결과'],
  ['en', 1280, 'Discover alternative services', 'Notion', 'Productivity tools', '‘Notion’ search results'],
] as const) {
  test(`${locale} home offers discovery before and after the count request fails`, async ({ page, request }, info) => {
    expect((await request.post(`${scenarioURL}/count-delayed-error`)).status()).toBe(204);
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const home = page.getByTestId('home-page');
    const search = page.getByTestId('home-hero').getByRole('link', { name: keyword, exact: true });
    const heading = home.getByRole('heading', { name: headline, level: 1, exact: true });
    const links = [
      [search, `/${locale}/search/product?query=${encodeURIComponent(keyword)}`, searchHeading],
      [home.getByRole('link', { name: category, exact: true }), `/${locale}/categories/productivity`, category],
      [home.getByRole('link', { name: /Figma E2E/ }), `/${locale}/products/figma-e2e?from=trending`, 'Figma E2E'],
      [
        home.getByRole('link', { name: /Recent Fixture/ }),
        `/${locale}/products/recent-fixture?from=recent`,
        'Recent Fixture',
      ],
    ] as const;
    const assertDiscovery = async () => {
      await expect(heading).toBeVisible();
      for (const [link, href] of links) {
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', href);
      }
      await expect(search).toBeFocused();
    };

    let releaseStatus: number;
    try {
      await page.goto(`/${locale}`, { waitUntil: 'commit' });
      await expect(heading).toBeVisible();
      await search.focus();
      await assertDiscovery();
    } finally {
      releaseStatus = (await request.post(`${scenarioURL}/release-count`)).status();
    }
    expect(releaseStatus, 'the count request was still pending when the fixture returned its error').toBe(204);

    await page.waitForLoadState('load');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await assertDiscovery();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath('home-without-count.png') });
    await search.press('Enter');
    await expect(page).toHaveURL(links[0][1]);
    await expect(page.getByRole('heading', { name: searchHeading, level: 1, exact: true })).toBeVisible();

    for (const [link, href, destinationHeading] of links.slice(1)) {
      await page.goto(`/${locale}`);
      await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
      await link.click();
      await expect(page).toHaveURL(href);
      await expect(page.getByRole('heading', { name: destinationHeading, level: 1, exact: true })).toBeVisible();
    }
  });
}

for (const [scenario, headline] of [
  ['count-positive', 'Discover 42 alternative services'],
  ['count-zero', 'Discover 0 alternative services'],
] as const) {
  test(`the ${scenario} response uses the actual count`, async ({ page, request }) => {
    expect((await request.post(`${scenarioURL}/${scenario}`)).status()).toBe(204);
    await page.goto('/en');
    await expect(page.getByRole('heading', { name: headline, level: 1, exact: true })).toBeVisible();
  });
}

test('a categories query error stays inside the category section and keeps the rest of home', async ({
  page,
  request,
}) => {
  expect((await request.post(`${scenarioURL}/category-error`)).status()).toBe(204);
  await page.goto('/en');
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load this section.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

for (const [locale, width, homeHeading, more, loadMore, retryMessage] of [
  ['ko', 390, '최근 등록 서비스', '더 보기', '이전 서비스 더 보기', '이전 서비스를 불러오지 못했습니다.'],
  ['en', 1280, 'Recently Added', 'View More', 'Load older services', 'Could not load older services.'],
] as const) {
  test(`${locale} reads the recent archive across a Korean week boundary and retries without losing cards`, async ({
    page,
    request,
  }, info) => {
    expect((await request.post(`${scenarioURL}/count-positive`)).status()).toBe(204);
    await page.setViewportSize({ width, height: 900 });
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    await page.goto(`/${locale}`);
    const heading = page.getByRole('heading', { name: homeHeading, exact: true });
    const archiveLink = heading.locator('../..').getByRole('link', { name: more, exact: true });
    await expect(archiveLink).toHaveAttribute('href', `/${locale}/recent`);
    await archiveLink.press('Enter');
    await expect(page).toHaveURL(`/${locale}/recent`);
    await expect(page.getByRole('heading', { name: homeHeading, level: 1 })).toBeVisible();

    const main = page.getByRole('main');
    const cards = main.locator('a[data-source="recent"]');
    const weeks = main.getByRole('heading', { level: 2 });
    const next = main.getByRole('button', { name: loadMore });
    await expect(cards).toHaveCount(16);
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await expect(cards.nth(8)).toContainText('Archive service 09');
    await expect(weeks).toHaveCount(1);

    const continuationCursors: string[] = [];
    const continuationRequested = Promise.withResolvers<void>();
    const releaseContinuation = Promise.withResolvers<void>();
    await page.route('http://127.0.0.1:16470/graphql', async route => {
      const payload = route.request().postDataJSON();
      if (payload?.operationName === 'RecentProductsForArchive' && payload.variables?.after) {
        continuationCursors.push(payload.variables.after);
        if (continuationCursors.length === 1) {
          await route.fulfill({
            json: { errors: [{ message: 'Fixture archive page unavailable' }] },
            headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' },
          });
          return;
        }
        if (locale === 'en') {
          continuationRequested.resolve();
          await releaseContinuation.promise;
        }
      }
      await route.continue();
    });
    await next.press('Enter');
    await expect(main.getByRole('alert')).toHaveText(retryMessage);
    await expect(cards).toHaveCount(16);
    await expect(next).toBeFocused();
    await page.screenshot({ path: info.outputPath('archive-retry.png') });

    try {
      await next.press('Enter');
      if (locale === 'en') {
        await continuationRequested.promise;
        await cards.nth(15).focus();
      }
    } finally {
      releaseContinuation.resolve();
    }
    await expect(cards).toHaveCount(18);
    await expect(main.getByRole('alert')).toHaveCount(0);
    const weekNames =
      locale === 'ko'
        ? ['2026년 12월 7일 주', '2026년 11월 30일 주']
        : ['Week of December 7, 2026', 'Week of November 30, 2026'];
    await expect(weeks).toHaveText(weekNames);
    await expect(cards.nth(16)).toContainText('Archive service 17');
    await expect(cards.nth(17)).toContainText('Archive service 18');
    await expect(
      main.getByRole('region', { name: weekNames[0] }).getByRole('link', { name: /Archive service 17/ })
    ).toBeVisible();
    await expect(
      main.getByRole('region', { name: weekNames[1] }).getByRole('link', { name: /Archive service 18/ })
    ).toBeVisible();
    await expect(cards.nth(locale === 'ko' ? 16 : 15)).toBeFocused();
    await expect(next).toHaveCount(0);
    expect(continuationCursors).toEqual(['archive-page-two', 'archive-page-two']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter(message => !message.includes('Fixture archive page unavailable'))).toEqual([]);
    await page.screenshot({ path: info.outputPath('archive-weeks.png'), fullPage: true });
  });
}

test('the recent archive sends readers to product search only while its GraphQL field is unavailable', async ({
  page,
  request,
}) => {
  try {
    expect((await request.post(`${scenarioURL}/archive-legacy`)).status()).toBe(204);
    await page.goto('/ko/recent');
    await expect(page).toHaveURL('/ko/search/product');

    expect((await request.post(`${scenarioURL}/archive-unavailable`)).status()).toBe(204);
    await page.goto('/en/recent');
    await expect(page).toHaveURL('/en/recent');
    await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  } finally {
    expect((await request.post(`${scenarioURL}/count-positive`)).status()).toBe(204);
  }
});
