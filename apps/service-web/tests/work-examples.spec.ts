import { expect, test } from '@playwright/test';

const githubRoadmap = 'https://github.com/github/roadmap';
const trelloRoadmap = 'https://trello.com/b/hjBDflxp/meteor-roadmap';
const trelloTemplate = 'https://templates.example/product-roadmap';
const contributionGuide = 'https://github.com/firstcontributions/first-contributions';

test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

test.beforeAll(async ({ request }) => {
  const pages = await Promise.all([
    request.get('/ko'),
    request.get('/ko/work-examples'),
    request.get('/ko/products/trello'),
  ]);
  for (const response of pages) await expect(response).toBeOK();
});

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const { hostname, href } = new URL(route.request().url());
    if (['localhost', '127.0.0.1'].includes(hostname)) return route.continue();
    if ([githubRoadmap, trelloRoadmap, trelloTemplate, contributionGuide].includes(href)) {
      return route.fulfill({ contentType: 'text/html', body: '<h1>외부 자료</h1>' });
    }
    return route.fulfill({ status: 204 });
  });
});

test('홈에서 로드맵 두 편을 열고 각 제작 도구와 공식 템플릿을 구별한다', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/ko');
  await page.getByRole('link', { name: '완성된 작업 예시' }).press('Enter');
  await expect(page).toHaveURL('/ko/work-examples');
  const results = page.getByRole('region', { name: '제품 로드맵' });
  const github = results.getByRole('listitem').filter({ hasText: 'GitHub 공개 제품 로드맵' });
  const trello = results.getByRole('listitem').filter({ hasText: 'Meteor의 이전 공개 로드맵' });
  await expect(github.getByRole('link', { name: '도구 상세 · GitHub' })).toHaveAttribute(
    'href',
    '/ko/products/github?from=work-examples'
  );
  await expect(github.getByRole('link', { name: /공식 템플릿/ })).toHaveCount(0);
  await expect(trello.getByRole('link', { name: /공식 템플릿/ })).toHaveAttribute('href', trelloTemplate);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('work-examples-ko-mobile.png'), fullPage: true, caret: 'initial' });

  await github.getByRole('link', { name: /예시 열기/ }).press('Enter');
  await expect(page).toHaveURL(githubRoadmap);
  await page.goBack();
  await trello.getByRole('link', { name: /예시 열기/ }).press('Enter');
  await expect(page).toHaveURL(trelloRoadmap);
  await page.goBack();
  await trello.getByRole('link', { name: /공식 템플릿/ }).press('Enter');
  await expect(page).toHaveURL(trelloTemplate);
  await page.goBack();
  await trello.getByRole('link', { name: '도구 상세 · Trello' }).press('Enter');
  await expect(page).toHaveURL('/ko/products/trello?from=work-examples');
  await expect(page.getByRole('heading', { name: 'Trello', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('영어 화면에서 작업 유형을 바꾸면 선택한 유형의 예시만 보인다', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/en/work-examples');
  const choice = page.getByRole('navigation', { name: 'Choose a type of work' }).getByRole('link', {
    name: 'Open-source contribution guide',
  });
  await choice.press('Enter');
  await expect(page).toHaveURL('/en/work-examples?type=contribution-guide');
  await expect(choice).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'GitHub public product roadmap' })).toHaveCount(0);
  const guide = page.getByRole('region', { name: 'Open-source contribution guide' });
  await expect(guide.getByRole('link', { name: /Open example/ })).toHaveAttribute('href', contributionGuide);
  await expect(guide.getByRole('link', { name: 'View tool · GitHub' })).toHaveAttribute(
    'href',
    '/en/products/github?from=work-examples'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  await page.screenshot({ path: info.outputPath('work-examples-en-desktop.png'), fullPage: true, caret: 'initial' });
  expect(errors).toEqual([]);
});

test('도구가 비공개로 바뀌면 관련 링크를 제거하고 확인 실패를 빈 결과와 구분한다', async ({ page, request }, info) => {
  const scenario = async (name: string) => {
    const response = await request.post(`http://127.0.0.1:16470/home-scenario/${name}`);
    expect(response.status()).toBe(204);
  };
  const title = page.getByRole('heading', { name: 'Meteor’s archived public roadmap' });
  const otherTitle = page.getByRole('heading', { name: 'GitHub public product roadmap' });
  const failure = page.getByRole('alert').filter({ hasText: 'Could not load the work examples.' });
  try {
    await scenario('count-positive');
    await page.goto('/en/work-examples');
    await expect(title).toBeVisible();

    await scenario('work-examples-trello-hidden');
    await page.reload();
    await expect(title).toHaveCount(0);
    await expect(page.locator(`a[href="${trelloRoadmap}"], a[href="${trelloTemplate}"]`)).toHaveCount(0);
    await expect(otherTitle).toBeVisible();
    await expect(failure).toHaveCount(0);

    await scenario('work-examples-tools-hidden');
    await page.reload();
    const empty = page.getByText('There are no public examples of this type right now.');
    await expect(empty).toBeVisible();
    await page.screenshot({ path: info.outputPath('work-examples-en-empty.png'), fullPage: true, caret: 'initial' });

    await scenario('work-examples-unavailable');
    await page.reload();
    await expect(failure).toBeVisible();
    await expect(empty).toHaveCount(0);
    await expect(otherTitle).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('work-examples-en-retry.png'), fullPage: true, caret: 'initial' });

    await scenario('count-positive');
    await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(title).toBeVisible();
    await expect(failure).toHaveCount(0);
  } finally {
    await scenario('count-positive');
  }
});
