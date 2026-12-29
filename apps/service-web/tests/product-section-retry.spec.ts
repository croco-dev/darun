import { expect, test } from '@playwright/test';
import { repeatUntil } from './helpers/repeat-until';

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
  [english, 'links', 'ProductOnProductLinks', 'Service links', 'Fixture website'],
  [korean, 'screenshot', 'GetPhotosOnProductPhotos', '스크린샷', 'Touch preview 1'],
  [english, 'features', 'ProductWithFeaturesOnProductFeatureList', 'Features', 'Touch feature'],
  [english, 'company-info', 'ProductBySlugOnProductCompany', 'Company Information', 'Fixture Company'],
  [korean, 'alternatives', 'ProductBySlugOnAlternativeProductList', '대안 서비스', 'Fixture Alternative'],
] as const;

test.use({ isMobile: false, hasTouch: false });

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

for (const [locale, width, galleryName, retryLabel, failureMessage, galleryImageUrls] of [
  [
    'ko',
    390,
    '스크린샷',
    '이미지 다시 불러오기',
    '이미지를 불러오지 못했습니다.',
    [0, 1, 2].map(index => `/images/default-product-icon.svg?gallery-retry=${index}`),
  ],
  [
    'en',
    1280,
    'Screenshots',
    'Retry image',
    'Could not load this image.',
    ['/images/android-chrome-512x512.png', '/images/main-hero-banner.png', '/images/android-chrome-192x192.png'],
  ],
] as const) {
  test(`${locale} can retry one gallery image without reloading the other screenshots`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const imageRequests: string[] = [];
    const failedImageRequests: string[] = [];
    let galleryQueries = 0;
    const releaseRetry = Promise.withResolvers<void>();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (
        message.type() === 'error' &&
        !(failedImageRequests.includes(message.location().url) && message.text().includes('503'))
      ) {
        errors.push(message.text());
      }
    });
    await page.route('**/graphql', async route => {
      const request = route.request();
      if (request.method() !== 'POST' || request.postDataJSON().operationName !== 'GetPhotosOnProductPhotos') {
        return route.continue();
      }
      galleryQueries++;
      const response = await route.fetch();
      const payload = await response.json();
      payload.data.productBySlug.screenshots.forEach((photo: { imageUrl: string }, index: number) => {
        photo.imageUrl = galleryImageUrls[index];
      });
      return route.fulfill({ response, json: payload });
    });
    const sourceUrl = (url: URL) =>
      url.pathname === '/_next/image' ? (url.searchParams.get('url') ?? '') : url.pathname + url.search;
    await page.route(
      url => url.hostname === 'localhost' && galleryImageUrls.some(imageUrl => imageUrl === sourceUrl(url)),
      async route => {
        const requestUrl = route.request().url();
        const imageUrl = sourceUrl(new URL(requestUrl));
        imageRequests.push(imageUrl);
        if (imageUrl === galleryImageUrls[1]) {
          failedImageRequests.push(requestUrl);
          if (failedImageRequests.length === 2) await releaseRetry.promise;
          if (failedImageRequests.length <= 2) {
            return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } });
          }
        }
        return route.continue();
      }
    );

    await page.goto(`/${locale}/search/product?query=section-retry-fixture`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await page.getByRole('link', { name: /Figma E2E/ }).click();

    const gallery = page.getByRole('region', { name: galleryName, exact: true });
    const first = gallery.getByRole('img', { name: 'Touch preview 1', exact: true });
    const third = gallery.getByRole('img', { name: 'Touch preview 3', exact: true });
    const recovered = gallery.getByRole('img', { name: 'Touch preview 2', exact: true });
    const retry = gallery.getByRole('button', { name: retryLabel });
    const notice = gallery.getByRole('status');
    await expect(first).toHaveJSProperty('complete', true);
    await expect(third).toHaveJSProperty('complete', true);
    const firstImage = await first.elementHandle();
    const thirdImage = await third.elementHandle();
    await expect(gallery.getByText('Touch preview 2', { exact: true })).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(notice).toHaveText(failureMessage);
    expect(galleryQueries).toBe(1);
    expect(failedImageRequests).toHaveLength(1);
    if (locale === 'en') expect(new URL(failedImageRequests[0]).pathname).toBe('/_next/image');

    await gallery.focus();
    await page.keyboard.press('Tab');
    await expect(
      gallery.getByRole('button', { name: `${locale === 'ko' ? '크게 보기' : 'Expand image'}: Touch preview 1` })
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(retry).toBeFocused();
    await expect(retry).toBeInViewport({ ratio: 1 });
    if (locale === 'ko') await expect.poll(() => gallery.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    const scrollLeft = await gallery.evaluate(element => element.scrollLeft);
    await gallery.screenshot({ path: info.outputPath('image-retry-focused.png'), scale: 'css', caret: 'initial' });
    const siblingRequests = imageRequests.filter(url => url !== galleryImageUrls[1]);

    try {
      await page.keyboard.press('Enter');
      await expect.poll(() => failedImageRequests.length).toBe(2);
      await expect(retry).toBeDisabled();
      await expect(retry).toBeFocused();
      await expect(recovered).toHaveCount(0);
      await page.keyboard.press('Enter');
    } finally {
      releaseRetry.resolve();
    }
    await expect(retry).toBeEnabled();
    await expect(retry).toBeFocused();
    await expect(notice).toHaveText(failureMessage);
    expect(await gallery.evaluate(element => element.scrollLeft)).toBe(scrollLeft);
    expect(failedImageRequests).toHaveLength(2);

    await page.keyboard.press('Enter');
    await expect(recovered).toBeVisible();
    await expect.poll(() => recovered.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(retry).toHaveCount(0);
    expect(await gallery.evaluate(element => element.scrollLeft)).toBe(scrollLeft);
    expect(await first.evaluate((image, original) => image === original, firstImage)).toBe(true);
    expect(await third.evaluate((image, original) => image === original, thirdImage)).toBe(true);
    expect(imageRequests.filter(url => url !== galleryImageUrls[1])).toEqual(siblingRequests);
    expect(failedImageRequests).toEqual(Array(3).fill(failedImageRequests[0]));
    expect(galleryQueries).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await gallery.screenshot({ path: info.outputPath('image-retry-recovered.png'), scale: 'css', caret: 'initial' });

    const zoomedScreenshot = page.getByRole('dialog').getByRole('img', { name: 'Touch preview 2', exact: true });
    await page.keyboard.press('Tab');
    await expect(
      gallery.getByRole('button', { name: `${locale === 'ko' ? '크게 보기' : 'Expand image'}: Touch preview 2` })
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(zoomedScreenshot).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await recovered.hover();
    const zoomIcon = gallery.locator('svg.lucide-maximize2').nth(1);
    const iconBounds = await zoomIcon.boundingBox();
    expect(iconBounds).not.toBeNull();
    await page.mouse.click(iconBounds!.x + iconBounds!.width / 2, iconBounds!.y + iconBounds!.height / 2);
    await expect(zoomedScreenshot).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const [locale, width, label, description] of [
  ['ko', 390, '고른 이유', '초대 없이 <example> 공동 편집'],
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
      if (locale === 'en') await expect(group.getByText('Why we picked it')).toHaveCount(0);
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
    await expect(group.getByRole('link', { name: /^Recent Fixture/ })).toBeVisible();
    await expect(group.locator('dl')).toHaveCount(0);
  });

  test(`older API keeps the existing alternatives in ${groupName} Markdown`, async ({ request }) => {
    const response = await request.get(url, { headers: { Accept: 'text/markdown' } });
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('text/markdown');
    expect(await response.text()).toContain('[Recent Fixture](https://www.darun.io/en/products/recent-fixture)');
  });
}

for (const [locale, width, groupName, official, more, labels] of [
  ['ko', 1280, '서비스 링크', 'Linear 공식 사이트', '더보기', ['링크 복사', '문서', '공식 홈페이지']],
  ['en', 390, 'Service links', 'Official website', 'More', ['Copy link', 'Documentation', 'Official Website']],
] as const) {
  test(`${locale} product links promote only the official site and fold the rest into the menu`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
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
    // The designated official link is the page's one primary action, even though a docs link is marked primary.
    const officialLink = group.getByRole('link', { name: new RegExp(`^${official}`) });
    await expect(officialLink).toHaveAttribute('href', 'https://example.com/visit');
    await expect(officialLink).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(officialLink).toHaveClass(/bg-dark-900/);
    const hero = page.getByRole('main').locator('a, button');
    await expect(hero.and(page.locator('[class*="bg-dark-900"]'))).toHaveCount(1);

    const trigger = group.getByRole('button', { name: more, exact: true });
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await repeatUntil(
      async () => {
        if ((await trigger.getAttribute('aria-expanded')) === 'true') return;
        await trigger.focus();
        await page.keyboard.press('Enter');
      },
      () => expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 })
    );
    const menu = page.locator(`#${await trigger.getAttribute('aria-controls')}`);
    const items = menu.locator('a, button');
    await expect(items).toHaveText([...labels]);
    await expect(items.first()).toBeFocused();
    const docs = items.nth(1);
    await expect(docs).toHaveAttribute('href', 'https://example.com/docs');
    await expect(docs.locator('img')).toBeVisible();
    await expect(docs.locator('img').locator('..')).toHaveCSS('background-color', 'rgb(17, 17, 17)');
    await expect(items.nth(2).locator('img')).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(docs).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('product-link-menu.png'), caret: 'initial' });
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    expect(errors).toEqual([]);
    expect(unapprovedIconRequests).toEqual([]);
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
            role: 'official',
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
    if (process.env['TOUCH_EVIDENCE_DIR'])
      await page.screenshot({ path: info.outputPath('section-error.png'), caret: 'initial' });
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
  expect(data).not.toHaveProperty('author');
  expect(data.mainEntity.author).toEqual(author);
});

test('healthy related content remains in the server response', async ({ request }) => {
  const response = await request.get('/en/products/figma-e2e');
  expect(response.ok()).toBe(true);
  const html = await response.text();
  expect(html).toMatch(/<img[^>]+alt="Touch preview 1"/);
  expect(html).toMatch(/<h3[^>]*>Touch feature<\/h3>/);
});

for (const [locale, width, heading, peerName] of [
  ['ko', 390, '같은 운영사의 다른 서비스', '같은 운영사 서비스'],
  ['en', 1280, 'Other services from this company', 'Company Peer'],
] as const) {
  test(`${locale} product detail links to peers below the company and omits an empty list`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/${locale}/products/company-anchor`);
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    const company = page.locator('#company-info');
    const title = company.getByRole('heading', { name: heading });
    const peer = company.getByRole('link', { name: new RegExp(peerName) });
    await expect(company.getByText('Fixture Studio')).toBeVisible();
    await expect(title).toBeVisible();
    await expect(peer).toHaveAttribute('href', `/${locale}/products/company-peer?from=company`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await peer.focus();
    await expect(peer).toBeFocused();
    await company.screenshot({ path: info.outputPath('company-peer-link.png'), scale: 'css', caret: 'initial' });
    await peer.press('Enter');
    await expect(page).toHaveURL(`/${locale}/products/company-peer?from=company`);
    await expect(page.getByRole('heading', { name: 'Company Peer', level: 1 })).toBeVisible();
    await expect(company.getByText('Fixture Studio')).toBeVisible();
    await expect(company.getByRole('status')).toHaveCount(0);
    await expect(title).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await company.screenshot({ path: info.outputPath('company-without-peers.png'), scale: 'css', caret: 'initial' });
    expect(errors).toEqual([]);
  });
}

test('a peer lookup failure leaves company details readable and can be retried', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('[GraphQL error] Fixture peer lookup unavailable')) {
      errors.push(message.text());
    }
  });
  await page.goto('/en/search/product?query=company-retry-fixture');
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  await page.getByRole('link', { name: /Company Anchor/ }).click();
  await expect(page).toHaveURL(/\/products\/company-retry(?:\?.*)?$/);
  const company = page.locator('#company-info');
  await expect(page.getByRole('heading', { name: 'Company Anchor', level: 1 })).toBeVisible();
  await expect(company.getByText('Fixture Studio')).toBeVisible();
  await expect(company.getByRole('alert')).toHaveText(english.error);
  const retry = company.getByRole('button', { name: english.retry });
  await expect(retry).toBeEnabled();
  await company.screenshot({ path: info.outputPath('company-peer-error.png'), scale: 'css', caret: 'initial' });

  await page.route('**/graphql', async route => {
    if (
      route.request().method() !== 'POST' ||
      route.request().postDataJSON().operationName !== 'OtherCompanyProducts'
    ) {
      return route.fallback();
    }
    const { variables } = route.request().postDataJSON();
    expect(variables).toEqual({ slug: 'company-retry', companyId: 'related-company', locale: 'en' });
    const fixture = await route.fetch({
      postData: {
        query: '',
        operationName: 'OtherCompanyProducts',
        variables: { ...variables, slug: 'company-anchor' },
      },
    });
    return route.fulfill({ response: fixture });
  });
  await retry.focus();
  await retry.press('Enter');
  await expect(company.getByRole('link', { name: /Company Peer/ })).toBeVisible();
  await expect(company.getByRole('alert')).toHaveCount(0);
  await expect(company.getByText('Fixture Studio')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test.describe('published articles on product detail', () => {
  test.beforeAll(async ({ request }) => {
    // The dev server compiles this route on first access, independently of the link being tested.
    const article = await request.get('/ko/magazines/service-magazine-fixture');
    expect(article.ok()).toBe(true);
  });

  for (const [locale, width, heading, moreLabel, retryLabel, failureCopy] of [
    ['ko', 390, '이 서비스를 소개한 글', '이전 글 더 불러오기', '다시 시도', '소개한 글을 불러오지 못했습니다.'],
    [
      'en',
      1280,
      'Articles featuring this service',
      'Load older articles',
      'Retry',
      'Could not load articles about this service.',
    ],
  ] as const) {
    test(`${locale} opens published articles from the product detail and isolates lookup failures`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      const errors: string[] = [];
      const failed = 'Fixture related magazine unavailable';
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error' && !message.text().startsWith(`[GraphQL error] ${failed}`)) {
          errors.push(message.text());
        }
      });

      const firstArticle = {
        id: 'service-magazine-fixture',
        slug: 'service-magazine-fixture',
        title: '팀 협업 도구 사용기',
        summary: '파일과 피드백을 정리한 방법을 소개합니다.',
      };
      const firstPage = [
        firstArticle,
        ...Array.from({ length: 5 }, (_, index) => ({
          id: `article-${index + 2}`,
          slug: `article-${index + 2}`,
          title: `업무 사례 ${index + 2}`,
          summary: null,
        })),
      ];
      const olderArticle = { id: 'older', slug: 'older', title: '이전 협업 기록', summary: null };
      let failInitial = locale === 'ko';
      let failOlder = locale === 'ko';
      let empty = false;
      await page.route('**/graphql', async route => {
        const request = route.request();
        if (request.method() !== 'POST' || request.postDataJSON().operationName !== 'ProductRelatedMagazines') {
          return route.fallback();
        }
        const { productId, first, after } = request.postDataJSON().variables;
        expect({ productId, first }).toEqual({ productId: 'touch-product', first: 6 });
        if (failInitial || (after && failOlder)) {
          return route.fulfill({ json: { errors: [{ message: failed }] } });
        }
        if (after) expect(after).toBe('related-page-2');
        const articles = empty ? [] : after ? [olderArticle] : firstPage;
        return route.fulfill({
          json: {
            data: {
              publishedMagazines: {
                __typename: 'PublishedMagazineConnection',
                edges: articles.map(node => ({
                  __typename: 'PublishedMagazineEdge',
                  node: { __typename: 'Magazine', ...node },
                })),
                pageInfo: {
                  __typename: 'PageInfo',
                  hasNextPage: !after && !empty,
                  endCursor: empty ? null : after ? 'end-of-related' : 'related-page-2',
                },
              },
            },
          },
        });
      });

      const productPath = `/${locale}/products/figma-e2e`;
      await page.goto(productPath);
      await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
      const section = page.getByRole('region', { name: heading });
      const product = page.getByRole('heading', { name: 'Figma E2E', level: 1 });
      await expect(product).toBeVisible();
      if (failInitial) {
        await expect(section.getByRole('alert')).toHaveText(failureCopy);
        await expect(page.getByText('Native scrolling with product photos and features.')).toBeVisible();
        await section.screenshot({
          path: info.outputPath('related-magazine-error.png'),
          scale: 'css',
          caret: 'initial',
        });
        failInitial = false;
        const retry = section.getByRole('button', { name: retryLabel });
        await retry.focus();
        await retry.press('Enter');
      }

      const links = section.getByRole('link');
      await expect(links).toHaveText(
        firstPage.map(({ title, summary }) => new RegExp(title + (summary ? '.*' + summary : '')))
      );
      const firstLink = links.first();
      if (locale === 'ko') await expect(firstLink).toBeFocused();
      await expect(firstLink).toHaveAttribute('href', `/${locale}/magazines/service-magazine-fixture`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const articleBoxes = await Promise.all([links.nth(0).boundingBox(), links.nth(1).boundingBox()]);
      expect(articleBoxes.every(Boolean)).toBe(true);
      if (locale === 'ko') {
        expect(articleBoxes[1]!.x).toBe(articleBoxes[0]!.x);
        expect(articleBoxes[1]!.y).toBeGreaterThan(articleBoxes[0]!.y);
      } else {
        expect(articleBoxes[1]!.x).toBeGreaterThan(articleBoxes[0]!.x);
        expect(articleBoxes[1]!.y).toBe(articleBoxes[0]!.y);
      }
      await section.screenshot({ path: info.outputPath('related-magazines.png'), scale: 'css', caret: 'initial' });

      const more = section.getByRole('button', { name: moreLabel });
      await more.focus();
      await more.press('Enter');
      if (failOlder) {
        await expect(section.getByRole('alert')).toHaveText('이전 글을 불러오지 못했습니다.');
        await expect(links).toHaveCount(6);
        failOlder = false;
        await more.press('Enter');
      }
      await expect(links).toHaveCount(7);
      await expect(links.last()).toHaveText(olderArticle.title);
      await expect(links.last()).toBeFocused();
      await expect(more).toHaveCount(0);

      if (locale === 'ko') {
        await firstLink.click();
      } else {
        await firstLink.focus();
        await firstLink.press('Enter');
      }
      await expect(page).toHaveURL(`/${locale}/magazines/service-magazine-fixture`);
      await expect(page.getByRole('heading', { name: firstArticle.title, level: 1 })).toBeVisible();
      const servicePath = `${productPath}?from=magazine`;
      const mention = page.getByRole('article').getByRole('link', { name: '협업 도구' });
      await expect(mention).toHaveAttribute('href', servicePath);
      await mention.press('Enter');
      const details = page.getByRole('dialog', { name: 'Figma E2E' });
      await expect(details).toContainText('Native touch scrolling fixture');
      await expect(details.getByRole('link')).toHaveAttribute('href', servicePath);
      await page.keyboard.press('Escape');
      await expect(details).toBeHidden();
      await expect(mention).toBeFocused();
      await mention.press('Enter');
      await expect(details).toBeVisible();
      // Closing and reopening in the same task leaves the dialog open for the reopened mention.
      await mention.evaluate(link => {
        if (!(link instanceof HTMLAnchorElement)) throw new Error('Expected a service link');
        document.querySelector<HTMLButtonElement>('dialog[open] button')!.click();
        link.click();
      });
      await expect(details).toBeVisible();
      await details.getByRole('button').click();
      await expect(mention).toBeFocused();
      const featuredProduct = page.getByRole('link', { name: /Figma E2E/ });
      await expect(featuredProduct).toHaveAttribute('href', servicePath);
      empty = true;
      const refreshed = page.waitForResponse(response => {
        const request = response.request();
        return (
          request.method() === 'POST' &&
          request.url().endsWith('/graphql') &&
          request.postDataJSON().operationName === 'ProductRelatedMagazines'
        );
      });
      await featuredProduct.click();
      await expect(product).toBeVisible();
      await refreshed;
      await expect(section).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
});

for (const [locale, width, heading, integration] of [
  ['ko', 390, '함께 쓰는 도구', '확인한 연동 방식'],
  ['en', 1280, 'Tools used together', 'Verified integration'],
] as const) {
  test(`${locale} shows companion tools separately from alternatives`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(`/${locale}/products/companion-fixture`);
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    const section = page.getByRole('region', { name: heading });
    const first = section.getByRole('link', { name: 'Notes' });
    const second = section.getByRole('link', { name: 'Tasks' });
    await expect(first).toHaveAttribute('href', `/${locale}/products/notes?from=companion`);
    await expect(second).toHaveAttribute('href', `/${locale}/products/tasks?from=companion`);
    await expect(section).toContainText('녹취 후 회의록 정리');
    await expect(section.getByText(integration, { exact: true })).toHaveCount(1);
    await expect(section).toContainText('회의록에서 작업을 보냅니다.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await section.screenshot({ path: info.outputPath('companion-products.png'), scale: 'css', caret: 'initial' });
    await first.focus();
    await first.press('Enter');
    await expect(page).toHaveURL(`/${locale}/products/notes?from=companion`);
    expect(errors).toEqual([]);
  });
}
