// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import { MagazineReadingNavigation } from '../app/[locale]/magazines/[slug]/MagazineReadingNavigation';
import ko from '../messages/ko.json';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../app/getServerClient', () => ({ getClient: () => ({ query }) }));
vi.mock('../i18n/navigation', () => ({ Link: 'a' }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: 'Magazine.reading' }) =>
    createTranslator({ locale: 'ko', namespace, messages: ko }),
}));

afterEach(cleanup);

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
