import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

const visualGuideUrl = 'https://visual.darun.io/guides/wiki-onboarding';

async function setScenario(request: APIRequestContext, name: string) {
  const response = await request.post(`http://127.0.0.1:16470/home-scenario/${name}`);
  expect(response.status()).toBe(204);
}

function browserErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(hostname) ? route.continue() : route.fulfill({ status: 204 });
  });
});

test('한국어 모바일 홈에서 목적을 고르고 서비스·매거진·Visual 상세를 구분한다', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors = browserErrors(page);
  await page.goto('/ko');
  const navigation = page.getByRole('navigation', { name: '목적별로 찾아보기' });
  await expect(navigation.getByRole('link', { name: '팀 위키 만들기' })).toHaveAttribute('href', '/ko/goals/team-wiki');
  await expect(navigation.getByRole('link', { name: '프로젝트 계획하기' })).toHaveAttribute(
    'href',
    '/ko/goals/project-planning'
  );
  await expect(navigation.getByRole('link', { name: '고객 지원 정리하기' })).toHaveAttribute(
    'href',
    '/ko/goals/customer-support'
  );
  await expectNoOverflow(page);
  await navigation.getByRole('link', { name: '팀 위키 만들기' }).tap();
  await expect(page).toHaveURL('/ko/goals/team-wiki');
  await expect(page.getByRole('heading', { name: '팀 위키 만들기', level: 1 })).toBeVisible();

  const services = page.getByRole('region', { name: '서비스', exact: true });
  await expect(services).toContainText('새 팀원을 위한 위키 화면을 함께 설계해 보세요.');
  const service = services.getByRole('link', { name: 'Figma E2E' });
  await expect(service).toHaveAttribute('href', '/ko/products/figma-e2e?from=goal');
  const magazine = page.getByRole('region', { name: '매거진' }).getByRole('link', { name: '팀 협업 도구 사용기' });
  await expect(magazine).toHaveAttribute('href', '/ko/magazines/service-magazine-fixture');
  const visual = page.getByRole('region', { name: 'Visual 화면 자료집' });
  await expect(visual).toContainText('처음 보는 팀원이 원하는 문서를 찾는 흐름을 살펴보세요.');
  await expect(visual.getByRole('link', { name: '팀 위키 첫 화면 모음' })).toHaveAttribute('href', visualGuideUrl);
  await expectNoOverflow(page);
  await page.screenshot({ path: info.outputPath('home-goals-ko-mobile.png'), fullPage: true, caret: 'initial' });

  await service.tap();
  await expect(page).toHaveURL('/ko/products/figma-e2e?from=goal');
  await expect(page.getByRole('heading', { name: 'Figma E2E', level: 1 })).toBeVisible();
  await page.goBack();
  await magazine.tap();
  await expect(page).toHaveURL('/ko/magazines/service-magazine-fixture');
  await expect(page.getByRole('heading', { name: '팀 협업 도구 사용기', level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('영어 데스크톱', () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1, viewport: { width: 1280, height: 900 } });

  test('키보드로 목적을 바꾸면 해당 목적의 추천과 빈 유형이 표시된다', async ({ page }, info) => {
    const errors = browserErrors(page);
    await page.goto('/en');
    const navigation = page.getByRole('navigation', { name: 'Explore by goal' });
    const planning = navigation.getByRole('link', { name: 'Plan a project' });
    await planning.press('Enter');
    await expect(page).toHaveURL('/en/goals/project-planning');
    await expect(planning).toHaveAttribute('aria-current', 'page');

    const services = page.getByRole('region', { name: 'Services' });
    await expect(services.getByRole('link', { name: 'Trello' })).toHaveAttribute(
      'href',
      '/en/products/trello?from=goal'
    );
    await expect(services).toContainText('See the order and progress of project tasks on one board.');
    await expect(page.getByRole('region', { name: 'Magazine' })).toContainText(
      'There are no recommendations of this type right now.'
    );
    await expectNoOverflow(page);
    await page.screenshot({ path: info.outputPath('home-goals-en-desktop.png'), fullPage: true, caret: 'initial' });

    await navigation.getByRole('link', { name: 'Organize customer support' }).press('Enter');
    await expect(page).toHaveURL('/en/goals/customer-support');
    await expect(page.getByRole('heading', { name: 'Organize customer support', level: 1 })).toBeVisible();
    await expect(services.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      '/en/products/github?from=goal'
    );
    await expect(services.getByRole('link', { name: 'Trello' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('공개 상태가 바뀐 추천을 빼고 로딩·빈 결과·조회 실패를 구분한다', async ({ page, request }, info) => {
    const errors = browserErrors(page);
    const service = page.getByRole('link', { name: 'Figma E2E', exact: true });
    const magazine = page.getByRole('link', { name: '팀 협업 도구 사용기' });
    const visual = page.getByRole('link', { name: '팀 위키 첫 화면 모음' });
    const loading = page.getByText('Loading recommendations…');
    const empty = page.getByText('There are no public recommendations for this goal yet.');
    const failure = page.getByRole('alert').filter({ hasText: 'Could not load the recommendations.' });

    try {
      // Warm the dynamic route before holding its API response.
      await expect(await request.get('/en/goals/team-wiki')).toBeOK();
      await setScenario(request, 'goals-delayed');
      await page.goto('/en/goals/team-wiki', { waitUntil: 'commit' });
      await expect(loading).toBeVisible();
      await expect(empty).toHaveCount(0);
      await setScenario(request, 'count-positive');
      await expect(service).toBeVisible();
      await expect(magazine).toHaveAttribute('href', '/en/magazines/service-magazine-fixture');
      await expect(visual).toHaveAttribute('href', visualGuideUrl);
      await expect(page.getByRole('region', { name: 'Visual guides' })).toContainText(
        'See how new teammates find the right document.'
      );

      await setScenario(request, 'goals-service-hidden');
      await page.reload();
      await expect(service).toHaveCount(0);
      await expect(magazine).toBeVisible();
      await expect(visual).toBeVisible();

      await setScenario(request, 'goals-magazine-deleted');
      await page.reload();
      await expect(service).toHaveCount(0);
      await expect(magazine).toHaveCount(0);
      await expect(visual).toBeVisible();

      await setScenario(request, 'goals-empty');
      await page.reload();
      await expect(empty).toBeVisible();
      await expect(visual).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('home-goals-en-empty.png'), fullPage: true, caret: 'initial' });

      await setScenario(request, 'goals-unavailable');
      await page.reload();
      await expect(failure).toBeVisible();
      await expect(empty).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('home-goals-en-retry.png'), fullPage: true, caret: 'initial' });

      await setScenario(request, 'count-positive');
      await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
      await page.getByRole('button', { name: 'Try again' }).press('Enter');
      await expect(service).toBeVisible();
      await expect(failure).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      await setScenario(request, 'count-positive');
    }
  });

  test('알 수 없는 목적은 추천 목록 대신 기존 없는 페이지를 연다', async ({ page }) => {
    await page.goto('/en/goals/unknown-goal');
    await expect(page.getByRole('heading', { name: 'Page Not Found', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/en');
    await expect(page.getByRole('navigation', { name: 'Explore by goal' })).toHaveCount(0);
  });
});
