import type { Metadata } from 'next';
import { expect, it, vi } from 'vitest';
import * as apps from '../app/apps/page';
import * as collections from '../app/collections/page';
import * as comparisons from '../app/comparisons/page';
import * as flowComparison from '../app/flows/compare/page';
import * as flows from '../app/flows/page';
import * as guides from '../app/guides/page';
import * as notFound from '../app/not-found';
import { generateMetadata } from '../app/page';
import * as saves from '../app/saves/page';
import * as similar from '../app/similar/page';
import * as writingExamples from '../app/writing-examples/page';

vi.mock('../app/VisualLayout', () => ({ VisualLayout: () => null }));
vi.mock('../app/serverContainer', () => ({ container: {} }));

const pages: [string, { metadata: Metadata }][] = [
  ['/apps', apps],
  ['/collections', collections],
  ['/comparisons', comparisons],
  ['/flows', flows],
  ['/flows/compare', flowComparison],
  ['/guides', guides],
  ['/saves', saves],
  ['/similar', similar],
  ['/writing-examples', writingExamples],
];

it.each(pages)('%s 화면은 홈이 아니라 자기 주소와 제목으로 검색되고 공유된다', (path, { metadata }) => {
  expect(metadata.alternates?.canonical).toBe(path);
  expect(metadata.openGraph?.url).toBe(path);
  expect(metadata.openGraph?.title).toBe(metadata.title);
});

it('플로우 비교 화면은 계속 검색 결과에서 빠진다', () => {
  expect(flowComparison.metadata.robots).toEqual({ index: false, follow: true });
});

it('화면 유형을 고른 주소의 제목에는 화면 유형의 한국어 이름을 쓴다', async () => {
  const metadata = await generateMetadata({ searchParams: Promise.resolve({ screenType: 'SIGN_UP' }) });
  expect(metadata.title).toBe('회원가입 화면 모음 — 다른 Visual');
  expect(metadata.openGraph?.title).toBe(metadata.title);
  expect(await generateMetadata({ searchParams: Promise.resolve({ screenType: '없는 유형' }) })).toEqual({});
});

it('없는 주소는 찾을 수 없음을 알리고 홈의 공유 정보와 대표 주소를 물려받지 않는다', () => {
  expect(notFound.metadata).toEqual({
    title: '페이지를 찾을 수 없어요 — 다른 Visual',
    description: null,
    alternates: null,
    openGraph: null,
    twitter: null,
  });
});
