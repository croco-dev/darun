import { expect, test } from '@playwright/test';

const korean = {
  locale: 'ko',
  loading: '불러오는 중입니다.',
  error: '이 영역을 불러오지 못했습니다.',
  retry: '다시 시도',
};
const english = {
  locale: 'en',
  loading: 'Loading…',
  error: 'Could not load this section.',
  retry: 'Try again',
};

const scenarios = [
  [english, 'links', 'ProductOnProductLinks', 'Product links', 'Fixture website'],
  [korean, 'screenshot', 'GetPhotosOnProductPhotos', '스크린샷', 'Touch preview 1'],
  [english, 'features', 'ProductWithFeaturesOnProductFeatureList', 'Features', 'Touch feature'],
  [english, 'company-info', 'ProductBySlugOnProductCompany', 'Company Information', 'Fixture Company'],
  [korean, 'alternatives', 'ProductBySlugOnAlternativeProductList', '다른 서비스', 'Fixture Alternative'],
] as const;

test.use({ isMobile: false, hasTouch: false });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

for (const [locale, width, label, description] of [
  ['ko', 390, '추천 이유', '초대 없이 <example> 공동 편집'],
  ['en', 1280, 'How it differs', 'Only local files are supported'],
] as const) {
  test(`${locale} alternative descriptions stay with the manual product on both public surfaces`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const base = `/${locale}/products/manual-alternative-fixture`;
    for (const [suffix, name] of [
      ['', locale === 'ko' ? '비슷한 서비스 목록' : 'Alternative products'],
      ['/alternatives', locale === 'ko' ? '대체 서비스 비교 목록' : 'Alternative products comparison'],
    ] as const) {
      await page.goto(base + suffix);
      await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
      const group = page.getByRole('group', { name, exact: true });
      await expect(group.getByText(label, { exact: true })).toBeVisible();
      await expect(group.locator('dl')).toHaveCount(1);
      await expect(group.getByText(description, { exact: true })).toBeVisible();
      await expect(group.locator('example')).toHaveCount(0);
      if (locale === 'en') await expect(group.getByText('Why we recommend it')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await group.screenshot({
        path: info.outputPath(suffix ? 'all-alternatives.png' : 'detail-alternatives.png'),
        caret: 'initial',
      });
    }
    expect(errors).toEqual([]);
  });
}

for (const [suffix, groupName] of [
  ['', 'Alternative products'],
  ['/alternatives', 'Alternative products comparison'],
] as const) {
  const url = '/en/products/legacy-alternative-fixture' + suffix;
  test(`older API keeps the existing alternatives in ${groupName} HTML`, async ({ page }) => {
    await page.goto(url);
    const group = page.getByRole('group', { name: groupName, exact: true });
    await expect(group.getByRole('link', { name: /Recent Fixture/ })).toBeVisible();
    await expect(group.locator('dl')).toHaveCount(0);
  });

  test(`older API keeps the existing alternatives in ${groupName} Markdown`, async ({ request }) => {
    const response = await request.get(url, { headers: { Accept: 'text/markdown' } });
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('text/markdown');
    expect(await response.text()).toContain('[Recent Fixture](https://www.darun.io/en/products/recent-fixture)');
  });
}

for (const [locale, width, groupName, labels] of [
  ['ko', 1280, '상품 링크', ['문서', '공식 홈페이지', 'Linear 공식 사이트']],
  ['en', 390, 'Product links', ['Documentation', 'Official Website', 'Linear 공식 사이트']],
] as const) {
  test(`${locale} product links use the designated link and role label`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const researchLogo = 'https://research-logo.example/linear.png';
    await page.route(researchLogo, route =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><rect width="22" height="22" fill="violet"/></svg>',
      })
    );
    await page.route(
      'https://res.cloudinary.com/dqddtkvmb/image/upload/v1709304777/images/icons/links/pvjgv9btsktstjkoarrl.svg',
      route =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="8" fill="white"/></svg>',
        })
    );
    const errors: string[] = [];
    const unapprovedIconRequests: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).hostname === 'third-party.example') unapprovedIconRequests.push(request.url());
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/${locale}/products/product-link-roles`);

    const group = page.getByRole('group', { name: groupName });
    const links = group.getByRole('link');
    await expect(links).toHaveText([...labels]);
    await expect(links.first()).toHaveAttribute('href', 'https://example.com/docs');
    await expect(links.first().locator('span').first()).toHaveClass(/bg-dark-900/);
    const globe = links.first().locator('img');
    await expect(globe).toBeVisible();
    await expect(globe.locator('..')).toHaveCSS('background-color', 'rgb(17, 17, 17)');
    await expect(links.nth(1).locator('img')).toHaveCount(0);
    const officialIcon = links.nth(2).locator('img');
    await expect(officialIcon).toHaveAttribute('src', researchLogo);
    await expect(officialIcon).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect
      .poll(() => officialIcon.evaluate(image => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await expect(links.nth(1).locator('span').first()).toHaveClass(/bg-white/);
    await expect(links.first()).toHaveAttribute('rel', 'noopener noreferrer');
    await links.first().focus();
    await page.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
    expect(unapprovedIconRequests).toEqual([]);
    await group.screenshot({ path: info.outputPath('product-link-order.png') });

    if (locale === 'en') {
      await page.route(
        'https://res.cloudinary.com/dqddtkvmb/image/upload/v1709304777/images/icons/links/pvjgv9btsktstjkoarrl.svg',
        route => route.fulfill({ contentType: 'image/svg+xml', body: 'invalid image bytes' })
      );
      await page.reload();
      await expect(links.first()).toHaveText('Documentation');
      await expect(links.first().locator('img')).toHaveCount(0);
      await expect(links.first().locator('svg').first()).toBeVisible();
      expect(errors).toEqual([]);
    }
  });
}

for (const [messages, sectionId, operation, heading, recoveredText] of scenarios) {
  const scenario = { ...messages, section: sectionId, operation, heading, recovered: recoveredText };
  const viewport = sectionId === 'screenshot' ? { width: 1280, height: 900 } : { width: 390, height: 844 };
  test(`${scenario.locale} ${scenario.section} can retry without replacing the product page`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    const requests = new Map<string, number>();
    const errors: string[] = [];
    const failure = 'Fixture section unavailable';
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().startsWith(`[GraphQL error] ${failure}`)) {
        errors.push(message.text());
      }
    });
    const release = Promise.withResolvers<void>();
    const requestVariables: { slug: string; locale: string }[] = [];
    await page.route('**/graphql', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const { operationName, variables } = route.request().postDataJSON();
      const count = (requests.get(operationName) ?? 0) + 1;
      requests.set(operationName, count);
      if (operationName !== scenario.operation) return route.continue();
      requestVariables.push(variables);
      if (count === 1) await release.promise;
      if (count <= 2) {
        return route.fulfill({
          json: { data: { productBySlug: null }, errors: [{ message: failure, path: ['productBySlug'] }] },
          headers: { 'Access-Control-Allow-Origin': 'http://localhost:16471' },
        });
      }
      const response = await route.fetch();
      const payload = await response.json();
      if (scenario.section === 'company-info') {
        payload.data.productBySlug.ownedCompany = {
          __typename: 'Company',
          id: 'fixture-company',
          name: scenario.recovered,
          type: null,
          address: null,
          startAt: null,
        };
      }
      if (scenario.section === 'alternatives') {
        payload.data.productBySlug.alternativeDetails = [
          {
            __typename: 'ProductAlternative',
            reason: null,
            difference: null,
            product: {
              __typename: 'Product',
              id: 'fixture-alternative',
              slug: 'fixture-alternative',
              name: scenario.recovered,
              logoUrl: '/images/default-product-icon.svg',
              summary: 'Alternate fixture',
              tags: [],
            },
          },
        ];
      }
      if (scenario.section === 'links') {
        payload.data.productBySlug.links = [
          {
            __typename: 'Link',
            id: 'fixture-link',
            title: scenario.recovered,
            link: 'https://example.com/',
            displayLink: '',
            iconUrl: '',
            role: null,
            isPrimary: true,
          },
        ];
      }
      return route.fulfill({ response, json: payload });
    });

    const isLinks = scenario.section === 'links';
    const section = isLinks
      ? page.getByRole('group', { name: scenario.heading })
      : page.locator(`#${scenario.section}`);
    const otherSection =
      scenario.section === 'features'
        ? page.locator('#screenshot').getByRole('img', { name: 'Touch preview 1', exact: true })
        : page.getByText('Touch feature');
    await page.goto(`/${scenario.locale}/search/product?query=section-retry-fixture`);
    // Navigate through the app so the injected browser response tests the client query after hydration.
    // Direct-entry failures and server HTML are covered separately below.
    const resultLink = page.getByRole('link', { name: /Figma E2E/ });
    // SSR can render the link before Next attaches its client navigation handler.
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await resultLink.click();
    try {
      await expect(page.getByRole('heading', { name: 'Figma E2E', level: 1 })).toBeVisible();
      await expect(page.getByText('Native scrolling with product photos and features.')).toBeVisible();
      await expect(otherSection).toBeVisible();
      await expect(section.getByRole('status')).toHaveText(scenario.loading);
      const toc = page.getByRole('navigation', {
        name: scenario.locale === 'ko' ? '상세 섹션 목차' : 'Section table of contents',
      });
      await expect(toc).toBeVisible();
      if (!isLinks) {
        await toc.getByRole('link', { name: scenario.heading, exact: true }).click();
        await expect(section).toBeFocused();
        await expect(page).toHaveURL(new RegExp(`#${scenario.section}$`));
      }
    } finally {
      release.resolve();
    }

    const alert = section.getByRole('alert');
    const retry = section.getByRole('button', { name: scenario.retry });
    // Let the notice become actionable before taking screenshots or beginning the next request.
    await expect(retry).toBeEnabled();
    await expect(alert).toHaveText(scenario.error);
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1);
    const settledRequests = new Map(requests);
    if (process.env['TOUCH_EVIDENCE_DIR']) await page.screenshot({ path: info.outputPath('section-error.png') });
    await retry.focus();
    await retry.press('Enter');
    await expect(alert).toHaveText(scenario.error);
    await expect.poll(() => requests.get(scenario.operation)).toBe(2);
    await expect(section).toBeFocused();
    await retry.click();
    const recovered =
      scenario.section === 'screenshot'
        ? section.getByRole('img', { name: scenario.recovered, exact: true })
        : section.getByText(scenario.recovered);
    await expect(recovered).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(otherSection).toBeVisible();
    if (isLinks) {
      await expect(page).toHaveURL(/\/products\/figma-e2e(?:\?.*)?$/);
    } else {
      await expect(page).toHaveURL(new RegExp(`#${scenario.section}$`));
    }
    expect(requestVariables).toEqual(
      Array.from({ length: 3 }, () => ({
        slug: 'figma-e2e',
        locale: scenario.locale,
      }))
    );
    settledRequests.set(scenario.operation, 3);
    for (const [operation, count] of settledRequests) {
      expect(requests.get(operation), operation).toBe(count);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('a missing product still shows the route not-found page', async ({ page }) => {
  await page.goto('/en/products/missing-fixture-product');
  await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
  await expect(page.locator('#detail-content')).toHaveCount(0);
});

test('opening a product directly still shows its overview when photo reads fail', async ({ page }) => {
  await page.goto('/ko/products/unavailable-photos');
  await expect(page.getByRole('heading', { name: 'Figma E2E', level: 1 })).toBeVisible();
  await expect(page.getByText('Native scrolling with product photos and features.')).toBeVisible();
  await expect(page.getByText('Touch feature')).toBeVisible();
  await expect(page.locator('#screenshot').getByRole('alert')).toHaveText('이 영역을 불러오지 못했습니다.');
});

test('company errors in structured data and the company section leave the product readable', async ({ page }) => {
  await page.goto('/en/products/unavailable-company');
  await expect(page.getByRole('heading', { name: 'Figma E2E', level: 1 })).toBeVisible();
  await expect(page.getByText('Native scrolling with product photos and features.')).toBeVisible();
  await expect(page.locator('#company-info').getByRole('alert')).toHaveText('Could not load this section.');
  const structuredData = page.locator('#product-structured-data');
  const data = JSON.parse((await structuredData.textContent()) ?? '{}');
  expect(data.mainEntity['@type']).toBe('SoftwareApplication');
  expect(data).not.toHaveProperty('author');
  expect(data.mainEntity).not.toHaveProperty('author');
});

test('a slow company lookup does not block the product and still supplies the structured data author', async ({
  page,
  request,
}) => {
  await page.goto('/en/products/delayed-company', { waitUntil: 'commit' });
  const company = page.locator('#company-info');
  try {
    await expect(page.getByRole('heading', { name: 'Figma E2E', level: 1 })).toBeVisible();
    await expect(page.getByText('Native scrolling with product photos and features.')).toBeVisible();
    await expect(page.getByText('Touch feature')).toBeVisible();
    await expect(company.getByRole('status')).toHaveText('Loading…');
  } finally {
    expect((await request.post('http://127.0.0.1:16470/release-company')).status()).toBe(204);
  }
  await expect(company.getByText('Delayed Company')).toBeVisible();
  const structuredData = page.locator('#product-structured-data');
  const data = JSON.parse((await structuredData.textContent()) ?? '{}');
  const author = { '@type': 'Organization', name: 'Delayed Company' };
  expect(data.author).toEqual(author);
  expect(data.mainEntity.author).toEqual(author);
});

test('healthy related content remains in the server response', async ({ request }) => {
  const response = await request.get('/en/products/figma-e2e');
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toMatch(/<img[^>]+alt="Touch preview 1"/);
  expect(html).toMatch(/<h3[^>]*>Touch feature<\/h3>/);
});
