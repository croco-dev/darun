import { expect, test, type Page } from '@playwright/test';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

// Column headers also hold the official link and the switch menu, so compare their accessible names.
async function expectColumns(page: Page, names: readonly string[]) {
  const columns = page.getByRole('columnheader');
  await expect(columns).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(columns.nth(index)).toHaveAccessibleName(name);
}

const productNames = ['Figma E2E', 'Collaboration and Project Planning Workspace for Distributed Product Teams'];

for (const [locale, title, rowNames] of [
  // Features come first. Both fixtures describe "Touch feature" with the same sentence, so it is read once in the
  // row of features both services have. Company is left out because neither fixture product has one.
  ['ko', '상세 비교표', ['둘 다 있는 기능', '설명', '추천 수', '태그']],
  ['en', 'Detailed comparison', ['Features both services have', 'Overview', 'Upvotes', 'Tags']],
] as const) {
  for (const width of [390, 1280]) {
    test(`${locale} comparison exposes both headers and retains keyboard controls at ${width}px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
      });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(`/${locale}/compare/figma-e2e/compare-fixture`);

      const table = page.getByRole('table', { name: new RegExp(title) });
      await expect(table).toBeVisible();
      const columns = table.getByRole('columnheader');
      await expect(columns).toHaveCount(productNames.length);
      for (const [i, name] of productNames.entries()) {
        await expect(columns.nth(i)).toHaveAccessibleName(name);
      }
      const rowHeaders = table.getByRole('rowheader');
      await expect(rowHeaders).toHaveCount(rowNames.length);
      for (const [i, name] of rowNames.entries()) await expect(rowHeaders.nth(i)).toHaveAccessibleName(name);
      const columnIds = await columns.evaluateAll(headers => headers.map(header => header.id));

      for (const columnId of columnIds) expect(columnId).toBeTruthy();
      const [sharedRow, ...pairedRows] = rowNames;
      const sharedHeader = page.getByRole('rowheader', { name: sharedRow, exact: true });
      const sharedCells = table.getByRole('row').filter({ has: sharedHeader }).locator('[role="cell"]');
      // The shared row holds one cell that belongs to both columns.
      await expect(sharedCells).toHaveCount(1);
      await expect(sharedCells).toHaveAttribute(
        'headers',
        `${await sharedHeader.getAttribute('id')} ${columnIds.join(' ')}`
      );
      await expect(sharedCells).toContainText('Touch feature');
      for (const name of pairedRows) {
        const rowHeader = page.getByRole('rowheader', { name, exact: true });
        const rowHeaderId = await rowHeader.getAttribute('id');
        expect(rowHeaderId).toBeTruthy();
        const cells = table.getByRole('row').filter({ has: rowHeader }).locator('[role="cell"]');
        await expect(cells).toHaveCount(2);
        for (const [i, columnId] of columnIds.entries()) {
          await expect(cells.nth(i)).toHaveAttribute('headers', `${rowHeaderId} ${columnId}`);
        }
      }

      const productHeader = await columns.first().boundingBox();
      const firstRowHeader = await table.getByRole('rowheader').first().boundingBox();
      expect(productHeader && firstRowHeader).toBeTruthy();
      expect(productHeader!.y + productHeader!.height).toBeLessThanOrEqual(firstRowHeader!.y);

      const summary = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: rowNames[1] }) });
      const summaries = summary.getByRole('cell');
      await expect(summaries.nth(0)).toContainText('Native touch scrolling fixture');
      await expect(summaries.nth(1)).toContainText('Overview of a shared workspace');
      const [first, second] = await Promise.all([summaries.nth(0).boundingBox(), summaries.nth(1).boundingBox()]);
      expect(first && second).toBeTruthy();
      // Both services stay side by side at every width; the column position tells them apart.
      expect(second!.x).toBeGreaterThanOrEqual(first!.x + first!.width);
      expect(Math.abs(second!.y - first!.y)).toBeLessThan(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await table.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
        await table.evaluate(element => element.clientWidth)
      );
      await page.screenshot({
        path: info.outputPath('comparison.png'),
        fullPage: true,
        style: 'nextjs-portal, .firebase-emulator-warning { visibility: hidden }',
        caret: 'initial',
      });

      await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
      const votes = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: rowNames[2] }) });
      // Vote counts are plain numbers; a count the API could not read shows as unknown instead of zero.
      await expect(votes.getByRole('cell').nth(0)).toHaveText('0');
      await expect(votes.getByRole('cell').nth(1)).toHaveText('—');
      await expect(votes.getByRole('cell').nth(1).getByRole('img')).toHaveAccessibleName(
        locale === 'ko' ? '추천 수 알 수 없음' : 'Upvote count unknown'
      );

      // The folded tag row opens from its own button and keeps the column headers in view while scrolling.
      const tags = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: rowNames[3] }) });
      const tagToggle = tags.getByRole('button');
      await expect(tagToggle).toHaveAttribute('aria-expanded', 'false');
      await expect(tags.locator('[role="cell"]').first()).toBeHidden();
      await tagToggle.press('Enter');
      await expect(tagToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(tags.getByRole('cell').first()).toBeVisible();
      await tags.scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 400);
      await expect.poll(async () => (await columns.first().boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);
      await expect(columns.first()).toBeInViewport();

      const link = page.getByRole('link', { name: /Figma E2E/ });
      await link.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/${locale}/products/figma-e2e(?:\\?|$)`));
      expect(errors).toEqual([]);
    });
  }
}

for (const [locale, width, criterion, definition, unconfirmed] of [
  ['ko', 390, '버전 기록', '이전 문서 상태 확인', '미확인'],
  ['en', 1280, 'Version history', 'Access to previous document states', 'Unconfirmed'],
] as const) {
  test(`linked features keep aligned HTML and Markdown cells in ${locale} at ${width}px`, async ({
    page,
    request,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
    });
    const path = `/${locale}/compare/linked-editor/linked-workspace`;
    await page.goto(path);

    const history = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(criterion) }) });
    await expect(history).toHaveCount(1);
    await expect(history.getByRole('rowheader')).toContainText(definition);
    await expect(history.getByRole('cell').nth(0)).toContainText('Shows named edits');
    await expect(history.getByRole('cell').nth(0)).toContainText('Reopens older documents');
    await expect(history.getByRole('cell').nth(1)).toContainText('Saves a daily copy');
    await expect(page.getByTestId('compare-row-feature-export-2')).toHaveText(unconfirmed);
    await expect(page.getByTestId('compare-row-feature-review-1')).toHaveText(unconfirmed);
    await expect(page.getByTestId('compare-row-feature-review-2')).toContainText('Routes edits for approval');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const markdown = await request.get(`${path}.md`);
    expect(markdown.ok()).toBe(true);
    const body = await markdown.text();
    expect(body).toContain(
      `| **${criterion}**<br>${definition} | **Activity log** — Shows named edits<br>**Restore** — Reopens older documents | **Snapshots** — Saves a daily copy |`
    );
    expect(body).toContain(`**Download** — Exports PDF \\| CSV | ${unconfirmed} |`);
    expect(body).toContain(`| ${unconfirmed} | **Approval queue** — Routes edits for approval |`);
    expect(errors).toEqual([]);
    await history.screenshot({ path: info.outputPath('linked-comparison.png'), caret: 'initial' });
  });
}

for (const badSide of ['legacy-compare', 'unavailable-compare', 'stalled-compare']) {
  test(`${badSide} retains product information without showing the available side as proof of missing features`, async ({
    page,
    request,
  }) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
    });
    const path = `/en/compare/linked-editor/${badSide}`;
    await page.goto(path);
    // The registered feature row needs both sides; the legacy API cannot list them.
    await expect(page.getByRole('table', { name: /Detailed comparison/ }).getByRole('rowheader')).toHaveCount(
      badSide === 'legacy-compare' ? 3 : 4
    );
    await expect(page.getByRole('alert').filter({ hasText: 'Feature comparison is unavailable.' })).toBeVisible();
    const markdown = await request.get(`${path}.md`);
    expect(markdown.ok()).toBe(true);
    const text = await markdown.text();
    expect(text).toContain('# Linked Editor vs Collaboration and Project Planning Workspace');
    expect(text).toContain('Feature comparison is unavailable.');
    expect(text).not.toContain('**Activity log**');
    expect(text).not.toContain('Unconfirmed');
  });
}

test.describe('Pinned comparison partner', () => {
  test.beforeAll(async ({ request }) => {
    // Compile the Next.js routes before timing the keyboard-driven navigation in dev mode.
    const result = await request.get('/ko/compare/linked-editor/linked-workspace');
    expect(result.ok()).toBe(true);
  });

  for (const [locale, width, compareLink, otherCompareLink, switchLabel, choicesLabel] of [
    [
      'ko',
      390,
      '나란히 비교: Linked Workspace',
      '나란히 비교: Recent Fixture',
      '다른 서비스로 바꾸기',
      'Linked Workspace 대신 비교할 서비스',
    ],
    [
      'en',
      1280,
      'Compare side by side: Linked Workspace',
      'Compare side by side: Recent Fixture',
      'Switch to another service',
      'Services to compare instead of Linked Workspace',
    ],
  ] as const) {
    test(`changes only the comparison partner in ${locale} at ${width}px`, async ({ page, context }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
      });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(`/${locale}/products/linked-editor`);
      const startComparison = page.getByRole('link', { name: compareLink, exact: true });
      await expect(startComparison).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(locale === 'ko' ? '편집자 추천' : 'Editor pick', { exact: true })).toBeVisible();
      await expect(
        page.getByText(locale === 'ko' ? '매일 스냅샷을 저장합니다' : 'Keeps daily snapshots', { exact: true })
      ).toBeVisible();
      const undescribed = page.getByRole('link', { name: otherCompareLink, exact: true });
      await expect(undescribed).toBeVisible();
      const card = undescribed.locator('../..');
      await expect(card.locator('dt')).toHaveCount(0);
      const candidateName = card.getByRole('heading', { name: 'Recent Fixture', exact: true });
      expect((await candidateName.boundingBox())?.width ?? 0).toBeGreaterThan(20);
      // Compare Fixture shares no comparison criterion with Linked Editor, yet still compares on registered features.
      await expect(page.locator('a[href$="/compare/linked-editor/compare-fixture"]')).toHaveCount(1);
      await startComparison.scrollIntoViewIfNeeded();
      const screenshotStyle = 'nextjs-portal, .firebase-emulator-warning { visibility: hidden }';
      await page.screenshot({
        path: info.outputPath('alternative-link.png'),
        style: screenshotStyle,
        caret: 'initial',
      });
      await startComparison.press('Enter');

      const firstPair = `/${locale}/compare/linked-editor/linked-workspace`;
      const nextPair = `/${locale}/compare/linked-editor/recent-fixture`;
      await expect(page).toHaveURL(new RegExp(`${firstPair}$`));
      // The second column offers its own alternatives, leaving out both services already compared.
      await page.getByRole('columnheader').nth(1).getByText(switchLabel, { exact: true }).click();
      const choices = page.getByRole('list', { name: choicesLabel, exact: true });
      // Each candidate shows its logo and a one-line summary next to its name.
      const next = choices.getByRole('link', { name: /^Recent Fixture/ });
      await expect(choices.getByRole('link')).toHaveCount(1);
      await expect(next).toHaveAttribute('href', nextPair);
      await next.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: info.outputPath('comparison-options.png'),
        style: screenshotStyle,
        caret: 'initial',
      });
      await next.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${nextPair}$`));
      await expectColumns(page, ['Linked Editor', 'Recent Fixture']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      const shared = await context.newPage();
      await shared.goto(page.url());
      await expectColumns(shared, ['Linked Editor', 'Recent Fixture']);
      await shared.close();
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${firstPair}$`));
      await expectColumns(page, ['Linked Editor', 'Linked Workspace']);
      expect(errors).toEqual([]);
    });
  }
});

test('retains the current comparison while candidate lookup is pending and unavailable', async ({ page, request }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
  await page.goto('/en/compare/legacy-compare/linked-editor', { waitUntil: 'commit' });
  const unavailable = page.getByRole('alert').filter({
    hasText:
      'Could not load the official sites, who each service suits, drawbacks, listed features, and other services to switch to.',
  });
  const columns = page.getByRole('columnheader');
  await expect(columns).toHaveCount(2);
  await expect(columns.nth(0)).toHaveAccessibleName(productNames[1]);
  await expect(columns.nth(1)).toHaveAccessibleName('Linked Editor');
  await expect(unavailable).toHaveCount(0);
  const release = await request.post('http://127.0.0.1:16470/release-comparison-options');
  expect(release.status()).toBe(204);
  await expect(unavailable).toBeVisible();
  await expect(columns).toHaveCount(2);
});

test('the mobile switch sheet covers the back-to-top button until it closes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
  await page.goto('/ko/compare/linked-editor/linked-workspace');
  const backToTop = page.getByRole('button', { name: '맨 위로' });
  // The button appears on a scroll, which counts only once the page has hydrated.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => window.scrollTo(0, 450));
    await expect(backToTop).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const buttonCenter = await backToTop.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  const topmostIsButton = () =>
    backToTop.evaluate((button, { x, y }) => button.contains(document.elementFromPoint(x, y)), buttonCenter);
  await expect.poll(topmostIsButton).toBe(true);

  const trigger = page.getByRole('columnheader').nth(1).getByRole('button', { name: '다른 서비스로 바꾸기' });
  await trigger.click();
  await expect(page.getByRole('list', { name: 'Linked Workspace 대신 비교할 서비스' })).toBeVisible();
  expect(await topmostIsButton()).toBe(false);
  await page.keyboard.press('Escape');
  await expect.poll(topmostIsButton).toBe(true);
});

const readSelection = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('compare-products') ?? 'null') as string[] | null);

const fillSelection = (page: Page, slugs: string[]) =>
  page.evaluate(list => {
    localStorage.setItem('compare-products', JSON.stringify(list));
    window.dispatchEvent(new Event('storage'));
  }, slugs);

test('the compare tray keeps both services for a new tab and starts empty after this tab opens the comparison', async ({
  page,
}) => {
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
  await page.goto('/ko/products/figma-e2e');
  await fillSelection(page, ['linked-editor', 'linked-workspace']);
  const compare = page.getByRole('complementary', { name: '비교할 서비스' }).getByRole('link', { name: '비교하기' });

  const newTabOpened = page.context().waitForEvent('page');
  await compare.click({ modifiers: ['ControlOrMeta'] });
  const newTab = await newTabOpened;
  await newTab.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  await expect(newTab.getByTestId('compare-column')).toHaveCount(2);
  expect(await readSelection(page)).toEqual(['linked-editor', 'linked-workspace']);
  await newTab.close();

  await compare.click();
  await page.waitForURL('**/ko/compare/linked-editor/linked-workspace');
  await expect(page.getByTestId('compare-column')).toHaveCount(2);
  expect(await readSelection(page)).toEqual([]);
});

for (const [added, remaining] of [
  ['manual-alternative-fixture', []],
  ['linked-editor', ['linked-editor']],
] as const) {
  test(`comparing an alternative leaves ${remaining.length} of the added services when ${added} is in the tray`, async ({
    page,
  }) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
    });
    await page.goto('/ko/products/manual-alternative-fixture/alternatives');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await fillSelection(page, [added]);
    await page.getByTestId('compare-with-link').first().click();
    await page.waitForURL('**/ko/compare/manual-alternative-fixture/*');
    await expect(page.getByTestId('compare-column')).toHaveCount(2);
    expect(await readSelection(page)).toEqual(remaining);
  });
}
