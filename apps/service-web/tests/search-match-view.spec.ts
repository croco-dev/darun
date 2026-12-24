import { expect, test } from '@playwright/test';

for (const [locale, width, labels] of [
  ['ko', 390, ['화면으로 보기', '상세 소개 일치', '카테고리 일치', '대표 화면 없음']],
  ['en', 1280, ['Show screenshots', 'Description match', 'Category match', 'No cover screenshot']],
] as const) {
  const route = `/${locale}/search/product?query=search-match-fixture`;

  test.beforeAll(async ({ request }) => {
    expect((await request.get(route)).ok()).toBe(true);
  });

  test(`keeps ranked search results when toggling screenshot view (${locale}, ${width}px)`, async ({ page }, info) => {
    const [toggle, description, category, noCover] = labels;
    const failures: string[] = [];
    let requests = 0;
    await page.route('**/*', intercepted => {
      const url = new URL(intercepted.request().url());
      return ['localhost', '127.0.0.1'].includes(url.hostname)
        ? intercepted.continue()
        : intercepted.fulfill({ status: 204 });
    });
    page.on('pageerror', error => failures.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') failures.push(message.text());
    });
    page.on('request', request => {
      if (
        request.method() === 'POST' &&
        new URL(request.url()).pathname === '/graphql' &&
        request.postDataJSON()?.operationName === 'SearchProductsOnSearchProductList'
      )
        requests++;
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    const switchView = page.getByRole('button', { name: toggle });
    const productLinks = page.locator('a[data-source="search"]');
    const cover = page.getByRole('img', { name: 'Service editor workspace' });
    await expect(switchView).toHaveAttribute('aria-pressed', 'false');
    await expect(productLinks).toHaveCount(3);
    await expect(productLinks.nth(0)).toContainText(description);
    await expect(productLinks.nth(0)).toContainText('Draft and share workspaces.');
    await expect(productLinks.nth(1)).toContainText(category);
    await expect(productLinks.nth(1)).toContainText('Productivity');
    await expect(productLinks.nth(2)).not.toContainText(description);
    await expect(productLinks.nth(2)).not.toContainText(category);
    await expect(cover).toHaveCount(0);
    const readDestinations = () => productLinks.evaluateAll(links => links.map(link => link.getAttribute('href')));
    const destinations = await readDestinations();
    const initialRequests = requests;
    await page.screenshot({ path: info.outputPath('search-list.png'), caret: 'initial' });

    await switchView.press('Space');
    await expect(switchView).toBeFocused();
    await expect(switchView).toHaveAttribute('aria-pressed', 'true');
    await expect(cover).toBeVisible();
    await cover.scrollIntoViewIfNeeded();
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText(noCover, { exact: true })).toHaveCount(2);
    expect(await readDestinations()).toEqual(destinations);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(route);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('search-screenshots.png'), caret: 'initial' });

    await switchView.press('Enter');
    await expect(switchView).toHaveAttribute('aria-pressed', 'false');
    await expect(cover).toHaveCount(0);
    expect(await readDestinations()).toEqual(destinations);
    expect(requests).toBe(initialRequests);
    expect(failures).toEqual([]);
  });
}
