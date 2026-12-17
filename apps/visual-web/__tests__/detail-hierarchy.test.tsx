// @vitest-environment jsdom
import { ToastProvider } from '@darun/ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import FlowComparisonPage from '../app/flows/compare/page';
import { FlowDetail } from '../features/flows/FlowDetail';
import type { FlowDetailData } from '../features/flows/useFlowDetail';
import { ScreenshotDetail } from '../features/screenshots/ScreenshotDetail';
import type { ScreenshotDetailData } from '../features/screenshots/useScreenshotDetail';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => vi.fn(),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../features/saves/useVisualSaveButton', () => ({
  useVisualSaveButton: () => ({
    saved: false,
    status: 'ready',
    retryStatus: () => {},
    isToggling: false,
    needsLogin: false,
    toggleError: false,
    toggle: () => {},
    retry: () => {},
  }),
}));
vi.mock('../features/collections/SaveButton', () => ({ SaveButton: () => null }));
vi.mock('../features/screenshots/ScreenshotComparisons', () => ({ ScreenshotComparisons: () => null }));
vi.mock('../features/screenshots/ScreenshotPatternExamples', () => ({ ScreenshotPatternExamples: () => null }));
vi.mock('../app/VisualLayout', () => ({ VisualLayout: () => null }));

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

const product = { id: 'shop', name: '상점', slug: 'shop', summary: null, logoUrl: '' };

// `contained` + `primary` is the one filled black button style.
const primaryActions = () =>
  [...document.querySelectorAll<HTMLElement>('a, button')].filter(element =>
    element.className.split(/\s+/).includes('bg-dark-900')
  );

function renderScreenshotDetail(relatedStatus: 'loaded' | 'loading') {
  const detail: ScreenshotDetailData = {
    id: 'b',
    imageUrl: '/b.png',
    imageAlt: '장바구니 화면',
    visibleText: null,
    title: '장바구니',
    platform: 'IOS',
    screenType: null,
    product,
    flows: [],
    relatedScreenshots: [],
    relatedScreenshotTotalCount: 0,
    previousScreenshot: null,
    nextScreenshot: null,
  };
  render(
    <ToastProvider>
      <ScreenshotDetail.ViewComponent
        status="loaded"
        detail={detail}
        retry={() => {}}
        relatedStatus={relatedStatus}
        retryRelated={() => {}}
        hasMoreFlows={false}
        loadingMoreFlows={false}
        loadMoreFlowsError={false}
        loadMoreFlows={() => {}}
      />
    </ToastProvider>
  );
}

it('gives the screen detail one primary action, the save button', () => {
  renderScreenshotDetail('loaded');
  expect(primaryActions().map(element => element.textContent)).toEqual(['저장']);
  const sameApp = screen.getByRole('link', { name: '이 앱의 화면 모두 보기' });
  expect(sameApp.getAttribute('href')).toBe('/?product=shop');
  expect(screen.getByRole('region', { name: product.name }).textContent).toContain('화면 1개');
});

it('shows the app screen count only after the same-app screens are read', () => {
  renderScreenshotDetail('loading');
  expect(screen.getByRole('region', { name: product.name }).textContent).not.toMatch(/화면 \d+개/);
});

const flow: FlowDetailData = {
  id: 'search-flow',
  title: '상품 검색하기',
  description: '',
  platform: 'WEB',
  flowType: 'SEARCH',
  stepCount: 1,
  steps: [
    {
      position: 0,
      caption: '검색어를 입력하세요.',
      screenshot: { id: 'search', imageUrl: '/search.png', imageAlt: '검색 화면', title: null },
    },
  ],
  product,
  relatedFlows: [],
  relatedFlowTotalCount: 0,
};

function renderFlow(logoUrl = '') {
  // The step thumbnails scroll their row; jsdom has no layout to scroll.
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: () => {} });
  render(
    <ToastProvider>
      <FlowDetail.ViewComponent
        status="loaded"
        detail={{ ...flow, product: { ...product, logoUrl } }}
        retry={() => {}}
        relatedStatus="loaded"
        retryRelated={() => {}}
      />
    </ToastProvider>
  );
}

it('shows the flow steps before the embed code', () => {
  renderFlow();
  const steps = screen.getByRole('region', { name: '플로우 단계 이미지' });
  const embed = screen.getByText('외부 글에 플로우 삽입');
  expect(steps.compareDocumentPosition(embed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('shows the comparison link as a button like the other header actions', () => {
  renderFlow();
  const compare = screen.getByRole('link', { name: '같은 유형의 플로우 비교' });
  const copy = screen.getByRole('button', { name: '링크 복사' });
  expect(compare.getAttribute('href')).toBe('/flows/compare?left=search-flow');
  expect(compare.className).not.toMatch(/(^|\s)underline(\s|$)/);
  expect(compare.className.split(/\s+/)).toEqual(expect.arrayContaining(copy.className.split(/\s+/).slice(0, 3)));
});

it("falls back to the app's initial when the flow has no logo", () => {
  renderFlow();
  const fallback = document.querySelector('header [data-logo-fallback]');
  expect(fallback?.textContent).toBe('상');
  expect(document.querySelector('header img')).toBeNull();
});

it('sends a comparison opened without a base flow to the flow list', async () => {
  const redirected = FlowComparisonPage({ searchParams: Promise.resolve({}) });
  await expect(redirected).rejects.toMatchObject({ digest: expect.stringContaining(';/flows;') });
});
