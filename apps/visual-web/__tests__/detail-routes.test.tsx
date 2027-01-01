import type { ReactElement, ReactNode } from 'react';
import { Children, isValidElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import AppPage, { generateMetadata as appMetadata } from '../app/apps/[slug]/page';
import ComparisonPage, { generateMetadata as comparisonMetadata } from '../app/comparisons/[id]/page';
import FlowPage, { generateMetadata as flowMetadata } from '../app/flows/[id]/page';
import GuidePage, { generateMetadata as guideMetadata } from '../app/guides/[slug]/page';
import ScreenshotPage, { generateMetadata as screenshotMetadata } from '../app/screenshots/[id]/page';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));
vi.mock('../app/VisualLayout', () => ({ VisualLayout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../features/screenshots', () => ({ ScreenshotDetail: () => null }));
vi.mock('../features/flows', () => ({ FlowDetail: () => null }));
vi.mock('../features/apps', () => ({ AppDetail: () => null }));
vi.mock('@darun/utils-router', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

beforeEach(() => {
  query.mockReset();
});
function initialDetail(node: ReactNode): unknown {
  for (const child of Children.toArray(node)) {
    if (!isValidElement(child)) continue;
    const element = child as ReactElement<{ initialDetail?: unknown; children?: ReactNode }>;
    if (element.props.initialDetail) return element.props.initialDetail;
    const nested = initialDetail(element.props.children);
    if (nested) return nested;
  }
}
const shot = {
  id: 'shot',
  title: null,
  imageUrl: '/search.svg',
  imageAlt: '검색 화면',
  product: { name: '메모', slug: 'memo' },
};
const flow = { id: 'flow', title: '검색 플로', product: { name: '메모', slug: 'memo' } };
const app = { id: 'memo', name: '메모', slug: 'memo', summary: '요약' };

it('서버의 화면 상세를 클라이언트에 전달하고 canonical·OG·대체 제목을 유지한다', async () => {
  query.mockResolvedValue({ data: { visualScreenshot: shot } });
  const params = Promise.resolve({ id: 'shot' });
  expect(initialDetail(await ScreenshotPage({ params }))).toEqual(shot);
  const metadata = await screenshotMetadata({ params });
  expect(metadata.title).toBe('검색 화면 — 메모 — 다른 Visual');
  expect(metadata.alternates?.canonical).toBe('/screenshots/shot');
  expect(metadata.openGraph).toMatchObject({ images: [{ url: '/search.svg', alt: '검색 화면' }] });
});
it('서버의 전체 플로 상세와 앱 상세를 전달하고 metadata를 유지한다', async () => {
  query.mockResolvedValueOnce({ data: { visualFlow: flow } }).mockResolvedValueOnce({ data: { productBySlug: app } });
  expect(initialDetail(await FlowPage({ params: Promise.resolve({ id: 'flow' }) }))).toEqual(flow);
  expect(initialDetail(await AppPage({ params: Promise.resolve({ slug: 'memo' }) }))).toEqual(app);
  query.mockResolvedValueOnce({ data: { visualFlow: flow } }).mockResolvedValueOnce({ data: { productBySlug: app } });
  expect(await flowMetadata({ params: Promise.resolve({ id: 'flow' }) })).toMatchObject({
    title: '검색 플로 — 메모 — 다른 Visual',
    alternates: { canonical: '/flows/flow' },
  });
  expect(await appMetadata({ params: Promise.resolve({ slug: 'memo' }) })).toMatchObject({
    title: '메모 — 다른 Visual',
    alternates: { canonical: '/apps/memo' },
  });
});
it('플로우 공유 설명은 받침으로 끝나는 제목에도 자연스러운 문장이다', async () => {
  query.mockResolvedValue({ data: { visualFlow: { ...flow, title: '회원가입' } } });
  const metadata = await flowMetadata({ params: Promise.resolve({ id: 'flow' }) });
  const description = '메모의 「회원가입」 UX 플로우를 단계별 화면으로 만나보세요.';
  expect(metadata.description).toBe(description);
  expect(metadata.openGraph?.description).toBe(description);
});
it('자료집 공유 카드는 현재 공개 목록의 첫 화면과 소개를 사용한다', async () => {
  const first = { imageUrl: 'https://example.com/z.png', imageAlt: '검색창과 최근 검색어' };
  const second = { imageUrl: 'https://example.com/a.png', imageAlt: '필터가 열린 화면' };
  const guide = { title: '검색과 필터', introduction: '검색 화면과 결과 필터를 비교합니다.', slug: 'search' };
  query
    .mockResolvedValueOnce({
      data: { visualGuide: { ...guide, items: [{ screenshot: first }, { screenshot: second }] } },
    })
    .mockResolvedValueOnce({ data: { visualGuide: { ...guide, items: [{ screenshot: second }] } } });
  const params = Promise.resolve({ slug: guide.slug });
  const title = '검색과 필터 — 다른 Visual';

  for (const { imageUrl, imageAlt } of [first, second]) {
    const card = { title, description: guide.introduction, images: [{ url: imageUrl, alt: imageAlt }] };
    expect(await guideMetadata({ params })).toMatchObject({
      title,
      description: guide.introduction,
      alternates: { canonical: '/guides/search' },
      openGraph: card,
      twitter: { ...card, card: 'summary_large_image' },
    });
  }
});
it('존재하지 않는 상세는 404이고 조회 장애를 404로 숨기지 않는다', async () => {
  query.mockResolvedValue({
    data: {
      visualScreenshot: null,
      visualFlow: null,
      visualGuide: null,
      productBySlug: null,
      visualScreenshotComparison: null,
    },
  });
  const params = Promise.resolve({ id: 'missing', slug: 'missing' });
  const pages = [ScreenshotPage, FlowPage, GuidePage, AppPage, ComparisonPage];
  const metadataReaders = [screenshotMetadata, flowMetadata, guideMetadata, appMetadata, comparisonMetadata];
  for (const page of pages) await expect(page({ params })).rejects.toThrow('NOT_FOUND');
  for (const metadata of metadataReaders)
    expect(await metadata({ params })).toEqual({
      title: '페이지를 찾을 수 없어요 — 다른 Visual',
      description: null,
      alternates: null,
      openGraph: null,
      twitter: null,
    });
  query.mockRejectedValue(new Error('합성 서버 조회 실패'));
  for (const read of [...pages, ...metadataReaders])
    await expect(read({ params })).rejects.toThrow('합성 서버 조회 실패');
});
