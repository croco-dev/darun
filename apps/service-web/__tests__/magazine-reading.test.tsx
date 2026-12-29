// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { MagazineBackground } from '../app/[locale]/magazines/[slug]/MagazineBackground';
import { MagazineReadingNavigation } from '../app/[locale]/magazines/[slug]/MagazineReadingNavigation';
import ko from '../messages/ko.json';

const { query, refresh } = vi.hoisted(() => ({ query: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../app/getServerClient', () => ({ getClient: () => ({ query }) }));
vi.mock('../i18n/navigation', () => ({ Link: 'a' }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: 'Magazine.reading' }) =>
    createTranslator({ locale: 'ko', namespace, messages: ko }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const slugs = ['one', 'two', 'three', 'four'];
const article = (index: number) => (slugs[index] ? { slug: slugs[index], title: `${index + 1}번째 글` } : null);

it.each([
  [0, ['다음 편: 2번째 글']],
  [1, ['이전 편: 1번째 글', '다음 편: 3번째 글']],
  [2, ['첫 편: 1번째 글', '이전 편: 2번째 글', '다음 편: 4번째 글']],
])('첫 편에서 %s편 뒤의 글에서 같은 글로 가는 카드를 두 번 보여 주지 않는다', async (index, cards) => {
  query.mockResolvedValue({
    data: {
      magazineReading: {
        authorId: 'author',
        hasMoreArticles: false,
        otherArticles: [],
        series: {
          name: '연재',
          position: index + 1,
          total: slugs.length,
          first: article(0),
          previous: article(index - 1),
          next: article(index + 1),
        },
      },
    },
  });
  const view = render(await MagazineReadingNavigation({ locale: 'ko', slug: slugs[index]! }));
  expect(
    [...view.container.querySelectorAll('li')].map(card =>
      [...card.querySelectorAll('span')].map(part => part.textContent).join(': ')
    )
  ).toEqual(cards);
});

const failure = new Error('lookup failed');
const origin = { title: '원래 글', prerequisites: [{ concept: '조사', slug: 'guide', title: '보충 글' }] };
const guide = { title: '보충 글', prerequisites: [{ concept: '설계', slug: 'design', title: '설계 글' }] };

function answerArticles(articles: Record<string, object | null | Error>) {
  query.mockImplementation(async ({ variables: { slug } }: { variables: { slug: string } }) => {
    const answer = articles[slug];
    if (answer instanceof Error) throw answer;
    return { data: { magazineBySlug: answer ?? null } };
  });
}

async function openBackground() {
  cleanup();
  render(
    await MagazineBackground({
      locale: 'ko',
      slug: 'guide',
      searchParams: Promise.resolve({ fromArticle: 'origin' }),
    })
  );
}

const returnLink = () => screen.queryByText(/원래 글로 돌아가기/);
const conceptLink = () => screen.queryByText(/설계 글/);

it('배경지식 조회가 실패하면 원래 글 링크는 남기고 배경지식만 다시 불러오게 한다', async () => {
  answerArticles({ origin, guide: failure });
  await openBackground();
  expect(returnLink()).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toBe('배경지식 목록을 불러오지 못했습니다.');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(refresh).toHaveBeenCalledTimes(1);

  answerArticles({ origin, guide });
  await openBackground();
  expect(conceptLink()).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each([
  ['관계가 확인되면 링크를 보여 준다', origin, true],
  ['관계가 없으면 링크를 만들지 않는다', { ...origin, prerequisites: [] }, false],
])('원래 글 조회가 실패하면 다시 불러오게 하고, %s', async (_name, recovered, linked) => {
  answerArticles({ origin: failure, guide });
  await openBackground();
  expect(returnLink()).toBeNull();
  expect(conceptLink()).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toBe('원래 글로 돌아가는 링크를 불러오지 못했습니다.');
  expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();

  answerArticles({ origin: recovered, guide });
  await openBackground();
  expect(Boolean(returnLink())).toBe(linked);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('배경지식과 원래 글 조회가 모두 실패해도 다시 시도 버튼은 하나만 보여 준다', async () => {
  answerArticles({ origin: failure, guide: failure });
  await openBackground();
  expect(screen.getByRole('alert').textContent).toBe(
    '배경지식 목록을 불러오지 못했습니다. 원래 글로 돌아가는 링크를 불러오지 못했습니다.'
  );
  expect(screen.getAllByRole('button', { name: '다시 시도' })).toHaveLength(1);
});

it('배경지식과 원래 글이 없으면 오류 안내를 보이지 않는다', async () => {
  answerArticles({ origin: null, guide: { title: '보충 글', prerequisites: [] } });
  await openBackground();
  expect(document.body.textContent).toBe('');
});

it('연재와 작성자 글 조회가 실패하면 다시 불러오게 하고 빈 결과에는 안내하지 않는다', async () => {
  const open = async () => {
    cleanup();
    render(await MagazineReadingNavigation({ locale: 'ko', slug: 'one' }));
  };
  query.mockRejectedValueOnce(failure);
  await open();
  expect(screen.getByRole('alert').textContent).toBe('이어 읽을 글을 불러오지 못했습니다.');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(refresh).toHaveBeenCalledTimes(1);

  query.mockResolvedValueOnce({
    data: {
      magazineReading: {
        authorId: 'author',
        hasMoreArticles: false,
        otherArticles: [{ slug: 'two', title: '다른 글' }],
        series: null,
      },
    },
  });
  await open();
  expect(screen.getByText('다른 글')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();

  query.mockResolvedValueOnce({ data: { magazineReading: null } });
  await open();
  expect(document.body.textContent).toBe('');
});
