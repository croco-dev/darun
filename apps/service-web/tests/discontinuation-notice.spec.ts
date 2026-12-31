import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\//, route => {
    const { hostname } = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

for (const viewport of [
  { width: 393, height: 851 },
  { width: 1280, height: 800 },
]) {
  test(`종료 안내 검색과 기존 주소에서 공식 공지 및 후속 제품을 찾는다 (${viewport.width}px)`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.setViewportSize(viewport);
    await page.goto('/ko/search/product?query=Orbit%20Classic');
    const searchResult = page.getByRole('link', { name: 'Orbit Classic', exact: true });
    await expect(searchResult).toHaveAttribute('href', '/ko/products/closed-service?from=search');
    await expect(page.getByText('검색 결과가 없습니다', { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: info.outputPath('notice-search.png'), caret: 'initial' });

    await searchResult.focus();
    await searchResult.press('Enter');
    await expect(page).toHaveURL(/\/ko\/products\/closed-service/);
    await expect(page).toHaveTitle(/Orbit Classic 종료 안내/);
    await expect(page.getByRole('heading', { name: 'Orbit Classic', exact: true })).toBeVisible();
    await expect(page.locator('time[datetime="2026-11-30"]')).toBeVisible();
    await expect(page.getByRole('link', { name: '공식 종료 공지' })).toHaveAttribute(
      'href',
      'https://example.com/orbit-closure'
    );
    await expect(
      page.getByRole('region', { name: '공식 후속 제품' }).getByRole('link', { name: 'Orbit Next' })
    ).toHaveAttribute('href', '/ko/products/figma-e2e?from=discontinuation-notice');
    await expect(
      page.getByRole('region', { name: '일반 대안' }).getByRole('link', { name: 'Another tool' })
    ).toHaveAttribute('href', '/ko/products/recent-fixture?from=discontinuation-notice');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: info.outputPath('notice-confirmed.png'), caret: 'initial' });

    await page.goto('/ko/products/closed-without-successor');
    await expect(page.getByText('공식 후속 제품이 확인되지 않았습니다.')).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /2026-11-30/);
    await expect(
      page.getByRole('region', { name: '일반 대안' }).getByRole('link', { name: 'Another tool' })
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath('notice-unconfirmed.png'), caret: 'initial' });
    expect(errors).toEqual([]);
  });
}

for (const [failed, width, failureMessage] of [
  ['SearchProductsOnSearchProductList', 393, '검색 결과를 불러오지 못했습니다.'],
  ['SearchDiscontinuationNotices', 1280, '종료 안내 검색 결과를 불러오지 못했습니다.'],
] as const) {
  test(`실패한 검색 유형 ${failed}만 다시 조회한다 (${width}px)`, async ({ page }, info) => {
    const term = 'search-match-fixture';
    const upstreamError = 'Fixture search operation unavailable';
    const errors: string[] = [];
    const calls: string[] = [];
    const retryResponse = Promise.withResolvers<void>();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes(upstreamError)) errors.push(message.text());
    });
    await page.setViewportSize({ width, height: 851 });
    await page.route('**/graphql', async route => {
      const request = route.request();
      if (request.method() !== 'POST') return route.fallback();
      const { operationName, variables } = request.postDataJSON();
      if (variables?.query !== term) return route.fallback();

      const firstAttempt = !calls.includes(operationName);
      calls.push(operationName);
      if (operationName === failed) {
        if (firstAttempt) return route.fulfill({ json: { errors: [{ message: upstreamError }] } });
        await retryResponse.promise;
      }
      if (operationName === 'SearchDiscontinuationNotices') {
        return route.fulfill({
          json: { data: { searchProductDiscontinuationNotices: [{ slug: 'closed-service', name: 'Orbit Classic' }] } },
        });
      }
      return route.fallback();
    });

    await page.goto('/ko/search/product');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    const search = page.getByRole('search').getByRole('combobox');
    await search.fill(term);
    await search.press('Enter');
    await expect(page).toHaveURL(`/ko/search/product?query=${term}`);
    const products = page.locator('a[data-source="search"]');
    const notice = page.getByRole('link', { name: 'Orbit Classic', exact: true });
    const healthy = failed === 'SearchDiscontinuationNotices' ? products.first() : notice;
    const retry = page.getByRole('button', { name: '다시 시도', exact: true });
    await expect(page.getByRole('alert').filter({ hasText: failureMessage })).toBeVisible();
    await expect(healthy).toBeVisible();
    await expect
      .poll(() => [...calls].sort())
      .toEqual(['FlowMatches', 'MagazineMatches', 'SearchDiscontinuationNotices', 'SearchProductsOnSearchProductList']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('search-only-one-failed.png'), caret: 'initial' });

    const previous = calls.length;
    try {
      await retry.press('Enter');
      await expect.poll(() => calls.slice(previous)).toEqual([failed]);
      await expect(healthy).toBeVisible();
    } finally {
      retryResponse.resolve();
    }
    await expect(notice).toHaveAttribute('href', '/ko/products/closed-service?from=search');
    await expect(products).toHaveCount(3);
    await expect(retry).toHaveCount(0);
    expect(calls.slice(previous)).toEqual([failed]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('search-both-recovered.png'), caret: 'initial' });
    expect(errors).toEqual([]);
  });
}

test('철회한 안내·일시 중지·미발행은 기존 주소에서 종료 안내를 표시하지 않는다', async ({ page }) => {
  for (const slug of ['withdrawn-notice', 'paused-service', 'unpublished-service']) {
    await page.goto(`/ko/products/${slug}`);
    await expect(page.getByRole('link', { name: '공식 종료 공지' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Orbit Classic', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
});
