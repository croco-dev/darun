import { expect, test } from '@playwright/test';

test('rechecks public history and restores saved categories with a publication cutoff', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    if (url.pathname === '/graphql' && route.request().method() === 'POST') {
      const op = route.request().postDataJSON();
      if (op.operationName === 'RecentlyViewedProduct') {
        const id = op.variables.id;
        return route.fulfill({
          json: {
            data: {
              product:
                id === 'hidden' ? null : { __typename: 'Product', id, slug: 'current-' + id, name: 'Public ' + id },
            },
          },
          headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' },
        });
      }
    }
    return route.continue();
  });
  await page.goto('/ko/categories/productivity');
  await page.getByRole('button', { name: '이 카테고리 저장' }).click();
  await expect(page.getByText('새 항목 확인 완료')).toBeVisible();
  await expect(page.getByText('새로 공개', { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const key = 'darun.savedCategories.v1';
    const items = JSON.parse(localStorage.getItem(key) ?? '[]');
    items[0].checked = Date.parse('2024-12-31T23:59:59Z');
    localStorage.setItem(key, JSON.stringify(items));
    localStorage.setItem(
      'darun.recentProducts.v1',
      JSON.stringify(['hidden', 'other', 'touch-product', '3', '4', '5', '6', '7', '8', '9'])
    );
  });
  await page.goto('/ko/products/figma-e2e');
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('darun.recentProducts.v1') ?? '[]')))
    .toEqual(['touch-product', 'hidden', 'other', '3', '4', '5', '6', '7', '8', '9']);
  await page.goto('/ko');
  const recent = page.getByRole('link', { name: /^Public / });
  await expect(recent).toHaveText([
    'Public touch-product',
    'Public other',
    'Public 3',
    'Public 4',
    'Public 5',
    'Public 6',
    'Public 7',
    'Public 8',
    'Public 9',
  ]);
  await expect(recent.first()).toHaveAttribute('href', '/ko/products/current-touch-product');
  await page.getByText('최근 본 서비스', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('history.png') });
  await page.getByRole('button', { name: 'Public other 기록 삭제' }).click();
  await expect(recent).toHaveCount(8);
  await page.getByText('기록 전체 삭제').click();
  await expect(recent).toHaveCount(0);
  await page.getByText('저장한 카테고리', { exact: true }).locator('..').getByRole('link').click();
  await expect(page).toHaveURL(/categories\/productivity$/);
  await expect(page.getByText('새로 공개', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('category.png') });
  await page.getByText('새 항목 확인 완료').click();
  await expect(page.getByText('새로 공개', { exact: true })).toHaveCount(0);
  await page.getByText('저장 해제', { exact: true }).click();
  await page.reload();
  await expect(page.getByText('이 카테고리 저장')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
