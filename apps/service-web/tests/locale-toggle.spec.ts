import { test, expect } from '@playwright/test';

for (const width of [1280, 390]) {
  test(`preserves search state through locale changes and browser history (${width}px) @smoke`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
      return route.continue();
    });

    await page.goto('/ko/search/product?query=figma');
    const search = page.getByRole('search').getByRole('searchbox');
    const english = page.getByRole('radio', { name: 'English', exact: true });
    const korean = page.getByRole('radio', { name: '한국어', exact: true });
    const result = page.getByRole('link', { name: /Figma E2E/ });
    await expect(result).toHaveAttribute('href', '/ko/products/figma-e2e?from=search');
    await english.click();
    await expect(page).toHaveURL('/en/search/product?query=figma');
    await expect(english).toHaveAttribute('aria-checked', 'true');
    await expect(search).toHaveValue('figma');
    await expect(result).toHaveAttribute('href', '/en/products/figma-e2e?from=search');
    await korean.focus();
    await korean.press('Enter');
    await expect(page).toHaveURL('/ko/search/product?query=figma');
    await expect(search).toHaveValue('figma');
    await expect(result).toHaveAttribute('href', '/ko/products/figma-e2e?from=search');

    const suffix =
      '?query=%EA%B0%80%EB%82%98%EB%8B%A4%EB%9D%BC%EB%A7%88%EB%B0%94%EC%82%AC%20%26%20zzzzzzzzzzzzzzzz&tag=ui&tag=ux&empty=#results';
    await page.goto(`/ko/search/product${suffix}`);
    await expect(search).toHaveValue('가나다라마바사 & zzzzzzzzzzzzzzzz');
    await korean.focus();
    await korean.press('ArrowRight');
    await expect(page).toHaveURL(`/en/search/product${suffix}`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(english).toHaveAttribute('aria-checked', 'true');
    await expect(search).toHaveValue('가나다라마바사 & zzzzzzzzzzzzzzzz');
    await expect(page.getByRole('heading', { name: /가나다라마바사 & zzzzzzzzzzzzzzzz/ })).toBeVisible();
    await expect(
      page.getByText('No services found for ‘가나다라마바사 & zzzzzzzzzzzzzzzz’.', { exact: true })
    ).toBeVisible();
    expect(await page.evaluate(() => new URLSearchParams(location.search).getAll('tag'))).toEqual(['ui', 'ux']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({
      path: test.info().outputPath('english-search.png'),
      fullPage: true,
      caret: 'initial',
    });

    await page.goBack();
    await expect(page).toHaveURL('/ko/search/product?query=figma');
    await expect(korean).toHaveAttribute('aria-checked', 'true');
    await expect(search).toHaveValue('figma');
    await expect(result).toHaveAttribute('href', '/ko/products/figma-e2e?from=search');
    await page.goForward();
    await expect(page).toHaveURL(`/en/search/product${suffix}`);
    await expect(english).toHaveAttribute('aria-checked', 'true');
    await expect(search).toHaveValue('가나다라마바사 & zzzzzzzzzzzzzzzz');
    await korean.focus();
    await korean.press('Enter');
    await expect(page).toHaveURL(`/ko/search/product${suffix}`);
    await expect(korean).toHaveAttribute('aria-checked', 'true');
    await expect(search).toHaveValue('가나다라마바사 & zzzzzzzzzzzzzzzz');
    await expect(
      page.getByText('‘가나다라마바사 & zzzzzzzzzzzzzzzz’에 맞는 서비스가 없습니다.', { exact: true })
    ).toBeVisible();

    await page.goto('/ko/products/figma-e2e?from=search#detail-content');
    await expect(page.getByRole('heading', { name: 'Figma E2E', exact: true })).toBeVisible();
    await english.focus();
    await english.press('Enter');
    await expect(page).toHaveURL('/en/products/figma-e2e?from=search#detail-content');
    await expect(english).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#detail-content')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
