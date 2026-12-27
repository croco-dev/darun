// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { ToastProvider } from '@darun/ui';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ScreenshotDetail } from '../features/screenshots/ScreenshotDetail';
import { ScreenshotImage } from '../features/screenshots/ScreenshotImage';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('../features/saves/useVisualAccount', () => ({
  useVisualAccount: () => null,
}));

afterEach(cleanup);

const cloudinaryScreen = 'https://res.cloudinary.com/demo/image/upload/v42/images/screen.png';

it('카드의 폭별 이미지 요청이 실패하면 원본을 시도하고 원본도 실패하면 다시 시도할 수 있다', () => {
  render(<ScreenshotImage src={cloudinaryScreen} alt="검색 화면" />);
  const image = screen.getByRole('img', { name: '검색 화면' });
  expect(image.getAttribute('srcset')).toContain(
    '/image/upload/c_limit,w_256/f_auto/q_auto/v42/images/screen.png 256w'
  );
  expect(image.getAttribute('sizes')).toBe('50vw');
  expect(image.getAttribute('src')).toBe(cloudinaryScreen);

  fireEvent.error(image);
  expect(image.getAttribute('srcset')).toBeNull();
  expect(screen.queryByRole('button', { name: '이미지 다시 시도' })).toBeNull();

  fireEvent.error(image);
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  const retried = screen.getByRole('img', { name: '검색 화면' });
  expect(retried.getAttribute('srcset')).toContain('256w');
  fireEvent.load(retried);
  expect(screen.queryByRole('button', { name: '이미지 다시 시도' })).toBeNull();
});

it.each([
  'https://external.test/demo/image/upload/v42/images/screen.png',
  'https://res.cloudinary.com.evil.test/demo/image/upload/v42/images/screen.png',
  'https://res.cloudinary.com/demo/image/upload/s--signature--/v42/images/screen.png',
  'https://res.cloudinary.com/demo/image/upload/c_crop,w_400/v42/images/screen.png',
  'https://res.cloudinary.com/demo/image/upload/v42/images/screen.png?token=fixture',
  'https://res.cloudinary.com/demo/image/upload/v42/images/screen.svg',
])('지원하는 공개 원본 형태가 아닌 URL은 그대로 읽는다 (%s)', src => {
  render(<ScreenshotImage src={src} alt="외부 화면" />);
  const image = screen.getByRole('img', { name: '외부 화면' });
  expect(image.getAttribute('src')).toBe(src);
  expect(image.getAttribute('srcset')).toBeNull();
});

it('retries the same image URL after repeated failures without remounting the page', () => {
  render(<ScreenshotImage src="/screen-a.png" alt="검색 화면" />);
  const first = screen.getByRole('img', { name: '검색 화면' });
  fireEvent.error(first);
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  const second = screen.getByRole('img', { name: '검색 화면' });
  expect(second).not.toBe(first);
  expect(second.getAttribute('src')).toBe('/screen-a.png');
  expect(screen.getByRole('button', { name: '이미지 다시 시도' }).hasAttribute('disabled')).toBe(true);
  fireEvent.error(second);
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  const third = screen.getByRole('img', { name: '검색 화면' });
  fireEvent.load(third);
  expect(third.getAttribute('src')).toBe('/screen-a.png');
  expect(screen.queryByRole('button', { name: '이미지 다시 시도' })).toBeNull();
});

it('keeps card navigation separate from the retry button', () => {
  const { container } = render(
    <ScreenshotImage src="/card.png" alt="카드 화면" href="/screenshots/card" linkLabel="카드 보기" />
  );
  fireEvent.error(screen.getByRole('img', { name: '카드 화면' }));
  const retry = screen.getByRole('button', { name: '이미지 다시 시도' });
  expect(retry.closest('a')).toBeNull();
  expect(screen.getByRole('link', { name: '카드 보기' }).textContent).toContain('이미지를 불러올 수 없어요.');
  expect(screen.getByRole('link', { name: '카드 보기' }).getAttribute('href')).toBe('/screenshots/card');
  fireEvent.click(retry);
  expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy');
});

it.each(['detail', 'step'] as const)('only enables %s zoom after a successful load, including recovery', variant => {
  const zoom = vi.fn();
  render(<ScreenshotImage src="/large.png" alt="큰 화면" variant={variant} onZoom={zoom} />);
  const image = screen.getByRole('img', { name: '큰 화면' });
  expect(image.getAttribute('fetchpriority')).toBe('high');
  expect(screen.queryByRole('button', { name: '확대' })).toBeNull();
  fireEvent.error(image);
  expect(screen.queryByRole('button', { name: '확대' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  expect(screen.queryByRole('button', { name: '확대' })).toBeNull();
  fireEvent.load(screen.getByRole('img', { name: '큰 화면' }));
  fireEvent.click(screen.getByRole('button', { name: '확대' }));
  expect(zoom).toHaveBeenCalledOnce();

  const recovered = screen.getByRole('img', { name: '큰 화면' });
  expect(fireEvent.keyDown(recovered, { key: 'Tab' })).toBe(true);
  expect(zoom).toHaveBeenCalledOnce();
  expect(fireEvent.keyDown(recovered, { key: 'Enter' })).toBe(false);
  expect(zoom).toHaveBeenCalledTimes(2);
});

it('loads a new source and ignores late events from the old source on A → B → A', () => {
  const { rerender } = render(<ScreenshotImage src="/a.png" alt="A" variant="step" />);
  const a = screen.getByRole('img', { name: 'A' });
  fireEvent.error(a);
  rerender(<ScreenshotImage src="/b.png" alt="B" variant="step" />);
  const b = screen.getByRole('img', { name: 'B' });
  fireEvent.error(a);
  fireEvent.load(b);
  expect(screen.queryByRole('button', { name: '이미지 다시 시도' })).toBeNull();
  rerender(<ScreenshotImage src="/a.png" alt="A" variant="step" />);
  fireEvent.error(screen.getByRole('img', { name: 'A' }));
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  fireEvent.load(screen.getByRole('img', { name: 'A' }));
  expect(screen.queryByRole('button', { name: '이미지 다시 시도' })).toBeNull();
});

it('recovers the real screenshot detail without repeating GraphQL reads, view tracking or saves', async () => {
  const operations: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(operation => {
      operations.push(operation.operationName ?? '');
      return new Observable(observer => {
        const data =
          operation.operationName === 'VisualScreenshotOnDetail'
            ? {
                visualScreenshot: {
                  id: 'a',
                  imageUrl: '/detail-a.png',
                  imageAlt: '상세 검색 화면',
                  title: '검색',
                  platform: 'WEB',
                  screenType: 'SEARCH',
                  capturedOn: null,
                  appVersion: null,
                  screenLocale: null,
                  product: {
                    id: 'sample',
                    name: '서비스',
                    slug: 'sample',
                    summary: '',
                    logoUrl: '',
                  },
                },
              }
            : operation.operationName === 'VisualSiblingScreenshotsOnDetail'
              ? {
                  visualScreenshot: {
                    id: 'a',
                    flows: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
                  },
                  visualScreenshots: { totalCount: 1, edges: [] },
                }
              : operation.operationName === 'VisualScreenshotComparisons'
                ? { visualScreenshotComparisons: [] }
                : operation.operationName === 'VisualScreenshotPatternExamples'
                  ? { visualScreenshotPatternExamples: null }
                  : { trackVisualScreenshotView: { tracked: true } };
        observer.next({ data });
        observer.complete();
      });
    }),
  });
  try {
    render(
      <ApolloProvider client={client}>
        <ToastProvider>
          <ScreenshotDetail id="a" />
        </ToastProvider>
      </ApolloProvider>
    );
    const image = await screen.findByRole('img', { name: '상세 검색 화면' });
    const initialOperations = [
      'VisualScreenshotOnDetail',
      'VisualSiblingScreenshotsOnDetail',
      'VisualScreenshotComparisons',
      'VisualScreenshotPatternExamples',
      'TrackVisualScreenshotView',
    ];
    expect(operations).toEqual(initialOperations);
    fireEvent.error(image);
    fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
    fireEvent.load(screen.getByRole('img', { name: '상세 검색 화면' }));
    expect(screen.getByRole('button', { name: '확대' })).toBeDefined();
    expect(operations).toEqual(initialOperations);
  } finally {
    cleanup();
    client.stop();
  }
});

it('does not steal focus from another control when a retry finishes', () => {
  render(
    <>
      <ScreenshotImage src="/focus.png" alt="초점 화면" />
      <button>다른 작업</button>
    </>
  );
  fireEvent.error(screen.getByRole('img', { name: '초점 화면' }));
  fireEvent.click(screen.getByRole('button', { name: '이미지 다시 시도' }));
  const otherControl = screen.getByRole('button', { name: '다른 작업' });
  otherControl.focus();
  fireEvent.load(screen.getByRole('img', { name: '초점 화면' }));
  expect(document.activeElement).toBe(otherControl);
});

it('React가 연결되기 전에 다 받은 이미지도 확대할 수 있다', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(390);
  render(<ScreenshotImage src="/screen-a.png" alt="검색 화면" variant="detail" onZoom={() => {}} />);
  vi.restoreAllMocks();

  expect(screen.getByRole('button', { name: '확대' })).toBeTruthy();
});

it.each(['detail', 'step'] as const)('offers a retry for a %s image that failed before React connected', variant => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  render(<ScreenshotImage src="/screen-a.png" alt="검색 화면" variant={variant} />);
  vi.restoreAllMocks();

  expect(screen.getByRole('button', { name: '이미지 다시 시도' })).toBeTruthy();
});

it('tries the original before giving up on a card image that failed before React connected', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  render(<ScreenshotImage src="https://res.cloudinary.com/darun/image/upload/v1/screen.png" alt="검색 화면" />);
  vi.restoreAllMocks();

  const image = screen.getByRole('img', { name: '검색 화면' });
  expect(image.hasAttribute('srcset')).toBe(false);
  fireEvent.error(image);
  expect(screen.getByRole('button', { name: '이미지 다시 시도' })).toBeTruthy();
});
