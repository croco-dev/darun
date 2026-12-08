import { expect, test, type Locator } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

const screenshotStyle = 'nextjs-portal, .firebase-emulator-warning { visibility: hidden }';

async function expectAboveSelectionBar(control: Locator, bar: Locator) {
  await expect
    .poll(async () => {
      const [focused, selection] = await Promise.all([control.boundingBox(), bar.boundingBox()]);
      return focused !== null && selection !== null && focused.y + focused.height <= selection.y;
    })
    .toBe(true);
}

async function tabToCoveredControl(control: Locator, bar: Locator) {
  await control.evaluate(element => {
    window.scrollBy({ top: element.getBoundingClientRect().bottom - window.innerHeight + 12, behavior: 'instant' });
  });
  const [covered, selection] = await Promise.all([control.boundingBox(), bar.boundingBox()]);
  expect(covered!.y + covered!.height).toBeGreaterThan(selection!.y);
  await control.page().keyboard.press('Tab');
  await expect(control).toBeFocused();
  await expectAboveSelectionBar(control, bar);
}

test.beforeAll(async ({ request }) => {
  const paths = ['/ko', '/ko/feature-discovery', '/ko/compare/linked-editor/linked-workspace'];
  const responses = await Promise.all(paths.map(path => request.get(path)));
  for (const response of responses) await expect(response).toBeOK();
});

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

test('finds mapped features and opens the matching comparison row with two products across pages', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko');
  await page.getByRole('link', { name: '기능으로 서비스 찾기' }).press('Enter');
  await expect(page).toHaveURL('/ko/feature-discovery');
  await page.getByRole('combobox', { name: '비교 기준' }).selectOption({ label: '버전 기록' });
  await page.getByRole('button', { name: '서비스 보기' }).press('Enter');
  await expect(page).toHaveURL('/ko/feature-discovery?criterion=history');
  await expect(page.getByText('이전 문서 상태 확인')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Linked Editor', exact: true })).toHaveCount(1);
  const editor = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Linked Editor', exact: true }) });
  await expect(editor.getByText('Shows named edits')).toBeVisible();
  await expect(editor.getByText('Reopens older documents')).toBeVisible();
  const editorSelection = page.getByRole('button', { name: 'Linked Editor 비교 선택', exact: true });
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  await editorSelection.press('Enter');
  await expect(editorSelection).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: '두 서비스 비교하기' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('feature-discovery-ko.png'), style: screenshotStyle });

  await page.getByRole('button', { name: 'History Editor 4 비교 선택', exact: true }).focus();
  const nextProduct = page.getByRole('link', { name: 'History Editor 5', exact: true });
  const selectionBar = page.getByRole('group', { name: '두 서비스 비교하기' });
  await tabToCoveredControl(nextProduct, selectionBar);
  await page.getByRole('button', { name: 'History Editor 23 비교 선택', exact: true }).focus();
  const showMore = page.getByRole('button', { name: '서비스 더 보기' });
  await tabToCoveredControl(showMore, selectionBar);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '서비스 더 보기' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Linked Workspace', exact: true })).toBeFocused();
  const workspaceSelection = page.getByRole('button', { name: 'Linked Workspace 비교 선택', exact: true });
  await workspaceSelection.press('Enter');
  await expect(editorSelection).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'History Editor 1 비교 선택', exact: true })).toBeDisabled();
  const compare = page.getByRole('link', { name: '두 서비스 비교하기' });
  await compare.press('Enter');
  await expect(page).toHaveURL('/ko/compare/linked-editor/linked-workspace#compare-field-feature-history');
  const criterion = page.getByRole('rowheader', { name: /버전 기록/ });
  await expect(criterion).toHaveAttribute('id', 'compare-field-feature-history');
  await expect(criterion).toBeFocused();
  await expect(criterion).toBeInViewport();
  await expect
    .poll(async () => {
      const [row, header] = await Promise.all([criterion.boundingBox(), page.getByRole('banner').boundingBox()]);
      return row !== null && header !== null && row.y >= header.y + header.height;
    })
    .toBe(true);
  await page.screenshot({ path: info.outputPath('feature-discovery-comparison.png'), style: screenshotStyle });
  expect(errors).toEqual([]);
});

test('focuses the comparison heading when the requested criterion is unavailable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/ko/compare/linked-editor/linked-workspace#compare-field-feature-no-longer-mapped');
  const heading = page.getByRole('group', { name: 'Linked Editor vs Linked Workspace 비교', exact: true });
  await expect(heading).toBeFocused();
  await expect(heading.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('announces the end of results and retains keyboard focus when the next page is now empty', async ({
  page,
  request,
}) => {
  const scenario = async (name: string) => {
    const response = await request.post(`http://127.0.0.1:16470/home-scenario/${name}`);
    expect(response.status()).toBe(204);
  };
  try {
    await scenario('features-ended');
    await page.goto('/en/feature-discovery?criterion=history');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await page.getByRole('button', { name: 'Show more services' }).press('Enter');
    const end = page.getByRole('status').filter({ hasText: 'There are no more services to show.' });
    await expect(end).toBeVisible();
    await expect(end).toBeFocused();
    await expectAboveSelectionBar(end, page.getByRole('group', { name: 'Compare two services' }));
    await expect(page.getByRole('button', { name: 'Show more services' })).toHaveCount(0);
  } finally {
    await scenario('count-positive');
  }
});

test('renders the English criterion and recovers from a query error separately from an empty directory', async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const scenario = async (name: string) => {
    const response = await request.post(`http://127.0.0.1:16470/home-scenario/${name}`);
    expect(response.status()).toBe(204);
  };
  try {
    const path = '/en/feature-discovery?criterion=review';
    await scenario('features-empty');
    await page.goto(path);
    await expect(page.getByText('No feature criteria are listed.')).toBeVisible();
    await scenario('features-unavailable');
    await page.reload();
    await expect(page.getByText('Could not load feature discovery.')).toBeVisible();
    await expect(page.getByText('No feature criteria are listed.')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('feature-discovery-en-retry.png'), style: screenshotStyle });
    await scenario('count-positive');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('combobox', { name: 'Comparison criterion' })).toHaveValue('review');
    await expect(page.getByRole('heading', { name: 'Document approval' })).toBeVisible();
    await expect(page.getByText('Request approval before publishing')).toBeVisible();
    await expect(page.getByText('Routes edits for approval')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Linked Editor', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    await page.screenshot({ path: info.outputPath('feature-discovery-en.png'), style: screenshotStyle });
    expect(errors).toEqual([]);
  } finally {
    await scenario('count-positive');
  }
});
