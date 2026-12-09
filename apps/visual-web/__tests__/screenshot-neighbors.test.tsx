// @vitest-environment jsdom

import { ToastProvider } from '@darun/ui';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adjacentScreenshots } from '../features/screenshots/relatedCollections';
import { ScreenshotDetail } from '../features/screenshots/ScreenshotDetail';
import type { ScreenshotDetailData } from '../features/screenshots/useScreenshotDetail';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => navigate,
}));
vi.mock('../features/collections/SaveButton', () => ({ SaveButton: () => null }));
vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));
vi.mock('../features/screenshots/ScreenshotComparisons', () => ({ ScreenshotComparisons: () => null }));
vi.mock('../features/screenshots/ScreenshotPatternExamples', () => ({ ScreenshotPatternExamples: () => null }));

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

const edge = (id: string, title: string | null = null) => ({
  node: { id, imageUrl: `/${id}.png`, imageAlt: `${id} 화면`, title },
});

describe('adjacentScreenshots', () => {
  it('finds the neighbors in the app list order', () => {
    expect(adjacentScreenshots([edge('a', '홈'), edge('b'), edge('c', '결제')], 'b')).toEqual({
      previous: { id: 'a', title: '홈' },
      next: { id: 'c', title: '결제' },
    });
  });

  it('offers no neighbor when the screen is outside the loaded window', () => {
    expect(adjacentScreenshots([edge('a'), edge('b')], 'z')).toEqual({ previous: null, next: null });
  });
});

const detail: ScreenshotDetailData = {
  id: 'b',
  imageUrl: '/b.png',
  imageAlt: '장바구니 화면',
  visibleText: null,
  title: '장바구니',
  platform: 'IOS',
  screenType: null,
  product: { id: 'shop', name: '상점', slug: 'shop', summary: null, logoUrl: '' },
  flows: [],
  relatedScreenshots: [],
  relatedScreenshotTotalCount: 0,
  previousScreenshot: { id: 'a', title: '홈' },
  nextScreenshot: { id: 'c', title: '결제' },
};

function renderDetail(overrides: Partial<ScreenshotDetailData> = {}) {
  render(
    <ToastProvider>
      <ScreenshotDetail.ViewComponent
        status="loaded"
        detail={{ ...detail, ...overrides }}
        retry={() => {}}
        relatedStatus="loaded"
        retryRelated={() => {}}
        hasMoreFlows={false}
        loadingMoreFlows={false}
        loadMoreFlowsError={false}
        loadMoreFlows={() => {}}
      />
    </ToastProvider>
  );
}

it('links the neighboring screens and moves with the arrow keys and swipes', () => {
  renderDetail();
  expect(screen.getByRole('link', { name: '이전 화면: 홈' }).getAttribute('href')).toBe('/screenshots/a');
  expect(screen.getByRole('link', { name: '다음 화면: 결제' }).getAttribute('href')).toBe('/screenshots/c');

  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(navigate).toHaveBeenLastCalledWith('/screenshots/c');
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(navigate).toHaveBeenLastCalledWith('/screenshots/a');

  const viewer = screen.getByRole('region', { name: '스크린샷 크게 보기' });
  fireEvent.touchStart(viewer, { touches: [{ clientX: 300, clientY: 100 }] });
  fireEvent.touchEnd(viewer, { changedTouches: [{ clientX: 150, clientY: 110 }] });
  expect(navigate).toHaveBeenLastCalledWith('/screenshots/c');
});

it('leaves the first screen without a previous link', () => {
  renderDetail({ previousScreenshot: null });
  expect(screen.queryByRole('link', { name: /^이전 화면/ })).toBeNull();
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  expect(navigate).not.toHaveBeenCalled();
});
