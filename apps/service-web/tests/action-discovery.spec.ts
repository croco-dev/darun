import { expect, test } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

const documentationUrl = 'https://docs.example/start?version=3#intro';
const httpDocumentationUrl = 'http://docs.example/start?version=3#intro';
const downloadUrl = 'https://files.example/desktop';

test.beforeAll(async ({ request }) => {
  // Compile the two development routes before timing keyboard navigation between them.
  const pages = await Promise.all([request.get('/ko'), request.get('/ko/actions?role=documentation')]);
  for (const response of pages) await expect(response).toBeOK();
});

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    if (['docs.example', 'files.example'].includes(url.hostname)) {
      return route.fulfill({ contentType: 'text/html', body: '<h1>Destination fixture</h1>' });
    }
    return route.fulfill({ status: 204 });
  });
});

test('finds distinct action destinations from the home page using a keyboard', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko');
  const links = page.getByRole('navigation', { name: '서비스 링크' });
  await links.getByRole('link', { name: '공식 문서 읽기' }).press('Enter');
  await expect(page).toHaveURL('/ko/actions?role=documentation');

  const main = page.getByRole('main');
  const guide = main.getByRole('link', { name: /드래프트 스튜디오.*https:\/\/docs\.example\/start/ });
  const httpGuide = main.getByRole('link', { name: /드래프트 스튜디오.*http:\/\/docs\.example\/start/ });
  const reference = main.getByRole('link', { name: /드래프트 스튜디오.*docs\.example\/reference/ });
  await expect(guide).toHaveAttribute('href', documentationUrl);
  await expect(httpGuide).toHaveAttribute('href', httpDocumentationUrl);
  await expect(reference).toHaveAttribute('href', 'https://docs.example/reference');
  await expect(main.getByRole('link', { name: '공식 문서 읽기', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('action-links-ko-mobile.png'), caret: 'initial' });
  await guide.press('Enter');
  await expect(page).toHaveURL(documentationUrl);
  await expect(page.getByRole('heading', { name: 'Destination fixture' })).toBeVisible();
  await page.goBack();
  await httpGuide.press('Enter');
  await expect(page).toHaveURL(httpDocumentationUrl);
  await expect(page.getByRole('heading', { name: 'Destination fixture' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('changes link type from another page and opens the download destination', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/ko/actions?role=documentation');
  const main = page.getByRole('main');
  const reference = main.getByRole('link', { name: /docs\.example\/reference/ });
  await expect(reference).toBeVisible();

  await main.getByRole('link', { name: '다음 페이지' }).press('Enter');
  await expect(main.getByRole('link', { name: /docs\.example\/cli/ })).toBeVisible();
  await expect(reference).toHaveCount(0);
  await main.getByRole('link', { name: '다운로드', exact: true }).press('Enter');
  await expect(page).toHaveURL('/ko/actions?role=download');
  const download = main.getByRole('link', { name: /드래프트 스튜디오.*files\.example\/desktop/ });
  await expect(download).toHaveAttribute('href', downloadUrl);
  await download.press('Enter');
  await expect(page).toHaveURL(downloadUrl);
  await expect(page.getByRole('heading', { name: 'Destination fixture' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('renders English results, empty and retry states independently', async ({ page, request }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const scenario = async (name: string) => {
    const response = await request.post(`http://127.0.0.1:16470/home-scenario/${name}`);
    expect(response.status()).toBe(204);
  };
  const route = '/en/actions?role=download';
  try {
    await scenario('actions-empty');
    await page.goto(route);
    await expect(page.getByText('No links of this type are listed.')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'View popular ranking', exact: true })
    ).toHaveAttribute('href', '/en/ranking');
    await page.screenshot({ path: info.outputPath('action-links-en-empty.png'), caret: 'initial' });
    // With no links of either type the home page offers no entry to this empty page.
    await page.goto('/en');
    await expect(page.getByRole('link', { name: 'Find services by feature', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Read official docs', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Download', exact: true })).toHaveCount(0);
    await page.goto(route);

    await scenario('actions-unavailable');
    await page.reload();
    await expect(page.getByRole('alert').filter({ hasText: 'Could not load the links.' })).toBeVisible();
    await expect(page.getByText('No links of this type are listed.')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('action-links-en-retry.png'), caret: 'initial' });

    await scenario('count-positive');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    const documentStartedAt = await page.evaluate(() => performance.timeOrigin);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(page).toHaveURL(route);
    await expect(page.getByRole('link', { name: /Draft Studio.*files\.example\/desktop/ })).toBeVisible();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStartedAt);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    await page.screenshot({ path: info.outputPath('action-links-en-desktop.png'), caret: 'initial' });
    expect(pageErrors).toEqual([]);
  } finally {
    await scenario('count-positive');
  }
});
