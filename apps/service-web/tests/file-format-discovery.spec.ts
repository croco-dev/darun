import { expect, test } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    if (url.hostname === 'example.com')
      return route.fulfill({ contentType: 'text/html', body: '<h1>Official documentation</h1>' });
    return route.fulfill({ status: 204 });
  });
});

test('홈에서 편집 가능한 형식을 찾고 각각의 공식 근거를 연다', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/ko');
  await page.getByRole('link', { name: '파일 형식으로 서비스 찾기' }).press('Enter');
  const main = page.getByRole('main');
  await main.getByLabel('파일 확장자').fill('.SVG');
  await main.getByLabel('하려는 작업').selectOption('EDIT');
  await main.getByRole('button', { name: '서비스 찾기' }).press('Enter');
  await expect(main.getByRole('link', { name: 'Draft Editor', exact: true })).toHaveAttribute(
    'href',
    '/ko/products/figma-e2e'
  );
  await expect(main.getByRole('link', { name: 'Draft Viewer', exact: true })).toHaveCount(0);
  const official = main.getByRole('link', { name: 'Draft Editor 공식 문서' });
  await expect(official).toHaveAttribute('href', 'https://example.com/docs/edit');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('file-format-ko-mobile.png'), fullPage: true, caret: 'initial' });
  await official.press('Enter');
  await expect(page.getByRole('heading', { name: 'Official documentation' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('확인되지 않은 형식과 동작, 조회 실패를 구분하고 영어 보기를 제공한다', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/en/file-formats?extension=svg&action=VIEW');
  await expect(page.getByRole('link', { name: 'Draft Viewer', exact: true })).toBeVisible();
  await page.getByLabel('Action').selectOption('EXPORT');
  await page.getByRole('button', { name: 'Find services' }).click();
  await expect(page.getByRole('link', { name: 'Draft Exporter', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Draft Exporter official documentation' })).toHaveAttribute(
    'href',
    'https://example.com/docs/export'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  await page.screenshot({ path: info.outputPath('file-format-en-desktop.png'), fullPage: true, caret: 'initial' });
  await page.getByLabel('File extension').fill('pdf');
  await page.getByRole('button', { name: 'Find services' }).click();
  await expect(page.getByText('No services have been verified for this action and file format.')).toBeVisible();
  await page.getByLabel('File extension').fill('xyz');
  await page.getByRole('button', { name: 'Find services' }).click();
  await expect(page.getByText('No services have been verified for this file format yet.')).toBeVisible();
  await page.getByLabel('File extension').fill('unavailable');
  await page.getByRole('button', { name: 'Find services' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load the file format results.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(errors).toEqual([]);
});
