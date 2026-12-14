import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    if (url.pathname === '/graphql' && route.request().method() === 'POST') {
      const op = route.request().postDataJSON();
      if (op.operationName === 'RecentlyViewedProducts') {
        const data: Record<string, unknown> = {};
        for (let slot = 0; slot < 10; slot += 1) {
          const id = op.variables[`id${slot}`];
          if (!op.variables[`has${slot}`]) continue;
          data[`p${slot}`] =
            id === 'hidden' ? null : { __typename: 'Product', id, slug: 'current-' + id, name: 'Public ' + id };
        }
        return route.fulfill({
          json: { data },
          headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' },
        });
      }
    }
    return route.continue();
  });
});
test('rechecks public history and deletes individual and all records', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.addInitScript(() => {
    if (location.pathname === '/ko/products/figma-e2e' && !localStorage.getItem('darun.recentProducts.v1')) {
      localStorage.setItem(
        'darun.recentProducts.v1',
        JSON.stringify(['hidden', 'other', '3', '4', '5', '6', '7', '8', '9', 'oldest'])
      );
    }
  });
  await page.goto('/ko/products/figma-e2e');
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('darun.recentProducts.v1') ?? '[]')))
    .toEqual(['touch-product', 'hidden', 'other', '3', '4', '5', '6', '7', '8', '9']);
  await page.reload();
  await expect(page.getByText('Figma E2E', { exact: true }).first()).toBeVisible();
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
  await page.getByText('최근 본 서비스', { exact: true }).evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: info.outputPath('history.png'), caret: 'initial' });
  await page.getByRole('button', { name: 'Public other 기록 삭제' }).click();
  await expect(recent).toHaveCount(8);
  await page.getByText('기록 전체 삭제').click();
  await expect(recent).toHaveCount(0);
  expect(errors).toEqual([]);
});
test('restores saved categories with a publication cutoff', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/ko/categories/productivity');
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  const save = page.getByRole('button', { name: '이 카테고리 저장' });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('새 항목 확인 완료')).toBeVisible();
  await expect(page.getByText('새로 공개', { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const key = 'darun.savedCategories.v1';
    const items = JSON.parse(localStorage.getItem(key) ?? '[]');
    items[0].checked = Date.parse('2024-12-31T23:59:59Z');
    items.push({ ...items[0], slug: '\ud800' });
    localStorage.setItem(key, JSON.stringify(items));
  });
  await page.goto('/ko');
  await page
    .getByRole('button', { name: '저장한 카테고리에서 생산성 도구 삭제' })
    .locator('..')
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(/categories\/productivity$/);
  await expect(page.getByText('새로 공개', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('category.png'), caret: 'initial' });
  const beforeConfirm = await page.evaluate(() => Date.now());
  await page.getByText('새 항목 확인 완료').click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('darun.savedCategories.v1') ?? '[]')[0].checked)
  ).toBeLessThanOrEqual(beforeConfirm);
  await expect(page.getByText('새로 공개', { exact: true })).toHaveCount(0);
  await page.getByText('저장 해제', { exact: true }).click();
  await page.reload();
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  await expect(page.getByText('이 카테고리 저장')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
  });
  await page.getByText('이 카테고리 저장').click();
  await expect(page.getByText(/이 기기에서 저장한 조건/)).toBeVisible();
  expect(errors).toEqual([]);
});
