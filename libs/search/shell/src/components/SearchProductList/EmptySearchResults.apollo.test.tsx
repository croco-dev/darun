import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { Component, Suspense, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchProductList } from './SearchProductList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const page = vi.hoisted(() => ({ locale: 'ko' }));

vi.mock('@darun/analytics-client', () => ({
  AnalyticsEvents: {},
  track: vi.fn(),
}));
vi.mock('next-intl', () => ({
  useLocale: () => page.locale,
  useTranslations: () => (key: string, values?: { query: string }) => (values ? `${key} ${values.query}` : key),
}));
vi.mock('@darun/utils-router', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@darun/products-shell', () => ({
  ProductCard: ({ product }: { product: { name: string } }) => <article>{product.name}</article>,
  ProductCardSkeleton: () => <div aria-hidden="true" />,
}));

class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>route failure</p> : this.props.children;
  }
}

const search = 'SearchProductsOnSearchProductList';
const categories = 'CompactCategoriesForSearchProductList';
const trending = 'CompactTrendingPreviewForSearchProductList';
const product = {
  __typename: 'Product',
  id: 'p1',
  slug: 'orbit',
  name: 'Orbit',
  logoUrl: null,
  summary: 'Work',
  tags: [],
};
const responses = {
  [categories]: {
    publicProductCategories: [
      {
        __typename: 'Category',
        id: 'c1',
        slug: 'design',
        labelKo: '디자인',
        labelEn: 'Design',
      },
    ],
  },
  [trending]: { rankedProducts: [{ ...product, voteCount: 7 }] },
};

describe('정상 0건 검색의 보조 조회 복구', () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: ApolloClient;
  let notices: { slug: string; name: string }[] | null;
  const requests: {
    name: string;
    query?: string;
    locale?: string;
    resolve: (data: Record<string, unknown>) => void;
    reject: (graphql: boolean) => void;
  }[] = [];

  beforeEach(() => {
    page.locale = 'ko';
    requests.length = 0;
    notices = [];
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName === 'SearchDiscontinuationNotices') {
              if (!notices) {
                observer.error(new Error('private network failure'));
                return;
              }
              observer.next({ data: { searchProductDiscontinuationNotices: notices } });
              observer.complete();
              return;
            }
            requests.push({
              name: operation.operationName ?? '',
              query: operation.variables.query ?? operation.variables.candidate ?? operation.variables.url,
              locale: operation.variables.locale,
              resolve: data => {
                observer.next({ data });
                observer.complete();
              },
              reject: graphql => {
                if (graphql) {
                  observer.next({
                    errors: [{ message: 'private upstream failure' }],
                  });
                  observer.complete();
                } else observer.error(new Error('private network failure'));
              },
            });
          })
      ),
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    client.stop();
    container.remove();
  });

  async function start(query: string) {
    await act(async () =>
      root.render(
        <ApolloProvider client={client}>
          <RouteBoundary>
            <Suspense fallback={<p>main loading</p>}>
              <SearchProductList query={query} />
            </Suspense>
          </RouteBoundary>
        </ApolloProvider>
      )
    );
  }

  async function render(count = 0, query = 'missing') {
    await start(query);
    await act(async () =>
      requests[0].resolve({
        productSearchResults: count ? [{ product, coverScreenshot: null, match: null }] : [],
      })
    );
  }

  it('주소 조회 실패를 미등록으로 표시하지 않고 재시도 후 새로 등록된 서비스로 연결한다', async () => {
    await render();
    const input = container.querySelector('input[inputmode=url]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'https://orbit.example');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.form!.requestSubmit());
    expect(requests[requests.length - 1]?.name).toBe('LookupOfficialUrl');
    await act(async () => requests[requests.length - 1]!.reject(true));
    const section = input.closest('section')!;
    expect(section.textContent).not.toContain('missing');
    await act(async () => section.querySelector<HTMLButtonElement>('[role=alert] button')!.click());
    await act(async () =>
      requests[requests.length - 1]!.resolve({ productsByOfficialUrl: { matches: [], canSuggest: true } })
    );
    await act(async () =>
      Array.from(section.querySelectorAll('button'))
        .find(button => button.textContent === 'send')!
        .click()
    );
    expect(requests[requests.length - 1]?.name).toBe('SuggestOfficialUrl');
    await act(async () =>
      requests[requests.length - 1]!.resolve({
        suggestOfficialUrl: { matches: [{ slug: 'orbit', name: 'Orbit', exact: true }], canSuggest: false },
      })
    );
    expect(section.querySelector('a')?.getAttribute('href')).toBe('/ko/products/orbit?from=search');
    expect(section.textContent).not.toContain('sent');
  });

  describe('공식 주소 제보가 끝나기 전에 다른 주소를 입력했을 때', () => {
    const first = 'https://first.example';
    const second = 'https://second.example';
    const suggestions = () => requests.filter(request => request.name === 'SuggestOfficialUrl');
    const section = () => container.querySelector('input[inputmode=url]')!.closest('section')!;
    const button = (label: string) =>
      Array.from(section().querySelectorAll('button')).find(candidate => candidate.textContent === label);

    async function type(url: string) {
      const input = section().querySelector<HTMLInputElement>('input[inputmode=url]')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, url);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    async function lookUp(url: string) {
      await type(url);
      await act(async () => section().querySelector('form')!.requestSubmit());
      await act(async () =>
        requests[requests.length - 1]!.resolve({ productsByOfficialUrl: { matches: [], canSuggest: true } })
      );
    }

    beforeEach(async () => {
      await render();
      await lookUp(first);
      await act(async () => button('send')!.click());
      await type(second);
    });

    it('보낸 주소와 함께 접수 결과를 알리고 새 주소에는 붙이지 않는다', async () => {
      expect(section().textContent).toContain(first);
      expect(section().textContent).toContain('sending');
      await lookUp(second);
      expect(button('send')?.disabled).toBe(true);

      await act(async () => suggestions()[0].resolve({ suggestOfficialUrl: { matches: [], canSuggest: true } }));
      const outcome = section().querySelector(`[data-suggested-url="${first}"]`);
      expect(outcome?.textContent).toContain(first);
      expect(outcome?.textContent).toContain('sent');
      expect(section().textContent).toContain('missing');
      expect(button('send')?.disabled).toBe(false);
      expect(suggestions().map(request => request.query)).toEqual([first]);
    });

    it('실패를 보낸 주소와 함께 알리고 그 주소로만 다시 보낸다', async () => {
      await lookUp(second);
      await act(async () => suggestions()[0].reject(true));
      const outcome = () => section().querySelector(`[data-suggested-url="${first}"]`);
      expect(outcome()?.textContent).toContain('failed');
      expect(suggestions()).toHaveLength(1);

      await act(async () => outcome()!.querySelector('button')!.click());
      expect(suggestions().map(request => request.query)).toEqual([first, first]);
      await act(async () => suggestions()[1].resolve({ suggestOfficialUrl: { matches: [], canSuggest: true } }));
      expect(outcome()?.textContent).toContain('sent');
      expect(button('send')?.disabled).toBe(false);
    });

    it('보낸 주소로 돌아온 조회가 진행 중이거나 실패해도 제보 상태를 알린다', async () => {
      const outcome = () => section().querySelector(`[data-suggested-url="${first}"]`)?.textContent;
      await type(first);
      await act(async () => section().querySelector('form')!.requestSubmit());
      expect(section().textContent).toContain('loading');
      expect(outcome()).toContain('sending');

      await act(async () => requests[requests.length - 1]!.reject(true));
      expect(section().textContent).toContain('error');
      expect(outcome()).toContain('sending');
      await act(async () => suggestions()[0].reject(true));
      expect(outcome()).toContain('failed');
      await act(async () => button('retry')!.click());
      await act(async () => suggestions()[1].resolve({ suggestOfficialUrl: { matches: [], canSuggest: true } }));
      expect(outcome()).toContain('sent');
      expect(section().textContent).toContain('error');
    });

    it('보낸 주소로 돌아오면 이미 접수했다고 알린다', async () => {
      await act(async () => suggestions()[0].resolve({ suggestOfficialUrl: { matches: [], canSuggest: true } }));
      await lookUp(first);
      expect(section().querySelector('[data-suggested-url]')).toBeNull();
      expect(section().textContent).toContain('sent');
      expect(button('send')).toBeUndefined();
    });
  });

  it('주소 모양의 검색어는 다시 입력하지 않아도 https 주소로 공식 주소를 조회한다', async () => {
    await render(0, 'notion.so');
    const lookup = requests.find(request => request.name === 'LookupOfficialUrl');
    expect(lookup?.query).toBe('https://notion.so');
    expect(container.querySelector<HTMLInputElement>('input[inputmode=url]')?.value).toBe('https://notion.so');
  });

  it.each(['notion.so?ref=1', 'notion.so#pricing', 'localhost.dev:8080/app'])(
    '경로 없이 물음표·샵·포트가 붙은 주소도 조회한다: %s',
    async query => {
      await render(0, query);
      expect(requests.find(request => request.name === 'LookupOfficialUrl')?.query).toBe(`https://${query}`);
    }
  );

  it('종료 안내를 읽지 못해도 결과가 없다고 알리고 다음 방법을 보여 준다', async () => {
    notices = null;
    await render();
    expect(container.textContent).toContain('list.discontinuationError');
    expectStaticResults();
  });

  it.each([
    ['다른 자판으로 친 주소', 'ㅜㅐ샤ㅐㅜ.채ㅡ'],
    ['점이 든 서비스 이름', 'Chart.js'],
  ])('%s는 이름 검색 결과 없음 안내를 그대로 두고 공식 주소를 조회하지 않는다', async (_, query) => {
    await render(0, query);
    expect(container.textContent).toContain('list.empty.noResults');
    expect(requests.some(request => request.name === 'LookupOfficialUrl')).toBe(false);
    expect(container.querySelector<HTMLInputElement>('input[inputmode=url]')?.value).toBe('');
  });

  it('주소 입력칸은 파일 확장자와 같은 국가 도메인도 주소로 조회한다', async () => {
    await render();
    const input = container.querySelector('input[inputmode=url]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'obsidian.md');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.form!.requestSubmit());
    expect(requests[requests.length - 1]?.name).toBe('LookupOfficialUrl');
    expect(requests[requests.length - 1]?.query).toBe('https://obsidian.md');
  });

  it('주소가 아닌 입력은 조회하지 않고 입력 예시를 알린다', async () => {
    await render();
    const input = container.querySelector('input[inputmode=url]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '노션');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.form!.requestSubmit());
    expect(requests.some(request => request.name === 'LookupOfficialUrl')).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.form!.querySelector('[role=alert]')?.textContent).toBe('invalid');
  });

  function expectStaticResults() {
    expect(container.textContent).toContain('list.empty.noResults');
    expect(container.querySelector('a[href$="/categories"]')).not.toBeNull();
    expect(container.textContent).not.toContain('route failure');
  }

  it.each([categories, trending] as const)(
    'starts both requests and renders the healthy region while %s is delayed',
    async delayed => {
      await render();
      expectStaticResults();
      expect(requests.map(request => request.name)).toEqual([search, categories, trending]);
      const healthy = delayed === categories ? trending : categories;
      await act(async () => requests.find(request => request.name === healthy)!.resolve(responses[healthy]));
      expect(container.textContent).toContain(healthy === categories ? '디자인' : 'Orbit');
      expect(container.querySelector('output, [role="status"]')?.textContent).toContain('list.empty.loading');
      await act(async () => requests.find(request => request.name === delayed)!.resolve(responses[delayed]));
      expectStaticResults();
      expect(container.textContent).toContain('디자인');
      expect(container.textContent).toContain('Orbit');
    }
  );

  it.each([
    [categories, false],
    [categories, true],
    [trending, false],
    [trending, true],
  ] as const)('retries only %s after failure (GraphQL: %s)', async (failed, graphql) => {
    await render();
    const healthy = failed === categories ? trending : categories;
    // This assertion also catches the old suspense waterfall before trying to settle a missing request.
    expect(requests.map(request => request.name)).toEqual([search, categories, trending]);
    await act(async () => {
      requests.find(request => request.name === healthy)!.resolve(responses[healthy]);
      requests.find(request => request.name === failed)!.reject(graphql);
    });
    expectStaticResults();
    expect(container.textContent).toContain(healthy === categories ? '디자인' : 'Orbit');
    expect(container.textContent).not.toContain('private');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    const retry = container.querySelector<HTMLButtonElement>('[role="alert"] + button')!;
    expect(retry?.textContent).toContain('list.empty.retry');
    await act(async () => retry.click());
    expect(requests.map(request => request.name)).toEqual([search, categories, trending, failed]);
    expectStaticResults();
    expect(container.textContent).toContain(healthy === categories ? '디자인' : 'Orbit');
    await act(async () => requests[3].reject(graphql));
    expectStaticResults();
    await act(async () => container.querySelector<HTMLButtonElement>('[role="alert"] + button')!.click());
    await act(async () => requests[4].resolve(responses[failed]));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('디자인');
    expect(container.textContent).toContain('Orbit');
    expect(requests.filter(request => request.name === search)).toHaveLength(1);
  });

  it('links an approved notice instead of showing the empty state, then discards it on a new lookup', async () => {
    notices = [{ slug: 'former-orbit', name: 'Orbit Classic' }];
    await render(0, 'Orbit Classic');
    expect(container.querySelector('a[href="/ko/products/former-orbit?from=search"]')?.textContent).toBe(
      'Orbit Classic'
    );
    expect(container.textContent).not.toContain('list.empty.noResults');

    notices = [];
    await start('different');
    await act(async () =>
      requests.find(request => request.query === 'different')!.resolve({ productSearchResults: [] })
    );
    expectStaticResults();
    expect(container.textContent).not.toContain('Orbit Classic');
  });

  it('answers with the services of the category a query names, even when it is far down the category list', async () => {
    const labels = ['게임', '교육', '금융', '뉴스', '생산성'];
    await render(0, '생산성');
    await act(async () =>
      requests
        .find(request => request.name === categories)!
        .resolve({
          publicProductCategories: labels.map((labelKo, index) => ({
            __typename: 'Category',
            id: `c${index}`,
            slug: `category-${index}`,
            labelKo,
            labelEn: `Category ${index}`,
          })),
        })
    );

    await act(async () =>
      requests
        .find(request => request.name === 'NamedCategoryProductsOnSearch')!
        .resolve({ productsByCategory: { totalCount: 17, edges: [{ node: { ...product, voteCount: 7 } }] } })
    );

    const links = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="/ko/categories/"]')];
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/ko/categories/category-4',
      '/ko/categories/category-0',
      '/ko/categories/category-1',
      '/ko/categories/category-2',
      '/ko/categories/category-3',
    ]);
    expect(links[0].textContent).toContain('list.category.viewAll');
    expect(container.querySelector('section article')?.textContent).toBe('Orbit');
    expect(container.textContent).not.toContain('list.empty.noResults');
  });

  describe.each([0, 1])('공개 카테고리 51개 중 마지막 이름을 자모가 나뉜 한글로 찾을 때 (결과 %i건)', count => {
    it('그 카테고리를 한 번만 앞에 보여 준다', async () => {
      await render(count, '협업 도구'.normalize('NFD'));
      const list = Array.from({ length: 51 }, (_, index) => ({
        __typename: 'Category',
        id: `c${index}`,
        slug: index === 50 ? 'collaboration' : `category-${index}`,
        labelKo: index === 50 ? '협업 도구' : `분류 ${index}`,
        labelEn: index === 50 ? 'Collaboration' : `Category ${index}`,
      }));
      await act(async () =>
        requests.find(request => request.name === categories)!.resolve({ publicProductCategories: list })
      );
      if (!count) {
        await act(async () =>
          requests
            .find(request => request.name === 'NamedCategoryProductsOnSearch')!
            .resolve({ productsByCategory: { totalCount: 1, edges: [{ node: { ...product, voteCount: 7 } }] } })
        );
      }
      const links = [...container.querySelectorAll('a[href^="/ko/categories/"]')].map(link =>
        link.getAttribute('href')
      );
      expect(links[0]).toBe('/ko/categories/collaboration');
      expect(links).toHaveLength(count ? 1 : 9);
      expect(new Set(links).size).toBe(links.length);
    });
  });

  it('says nothing was found when the named category has no public service', async () => {
    await render(0, '디자인');
    await act(async () => requests.find(request => request.name === categories)!.resolve(responses[categories]));
    await act(async () =>
      requests
        .find(request => request.name === 'NamedCategoryProductsOnSearch')!
        .resolve({ productsByCategory: { totalCount: 0, edges: [] } })
    );

    expect(container.textContent).toContain('list.empty.noResults 디자인');
    expect(container.querySelector('a[href="/ko/categories/design"]')).toBeNull();
  });

  it('retries the services of a named category after they fail to load', async () => {
    await render(0, '디자인');
    await act(async () => requests.find(request => request.name === categories)!.resolve(responses[categories]));
    const named = () => requests.filter(request => request.name === 'NamedCategoryProductsOnSearch');
    await act(async () => named()[0].reject(false));

    expect(container.textContent).not.toContain('list.empty.noResults');
    await act(async () => container.querySelector<HTMLButtonElement>('section [role="alert"] button')!.click());
    await act(async () =>
      named()[1].resolve({ productsByCategory: { totalCount: 1, edges: [{ node: { ...product, voteCount: 7 } }] } })
    );
    expect(container.querySelector('section [role="alert"]')).toBeNull();
    expect(container.querySelector('section article')?.textContent).toBe('Orbit');
  });

  it.each([
    ['노션', 'list.empty.description'],
    ['notion', 'list.empty.descriptionLatin'],
  ])('suggests what to try next for the script %s was typed in', async (query, advice) => {
    await render(0, query);
    expect([...container.querySelectorAll('p')].map(paragraph => paragraph.textContent)).toContain(advice);
  });

  it('does not request suggestions for a nonempty main result', async () => {
    await render(1, 'shtus');
    expect(container.textContent).toContain('Orbit');
    expect(requests.map(request => request.name)).toEqual([search, categories]);
  });

  function correctionLink() {
    return [...container.querySelectorAll('a')].find(link =>
      link.textContent?.includes('list.empty.keyboardCorrection')
    );
  }

  it('offers a link to the exact public name only after the original search completes empty', async () => {
    await start('shtus');
    expect(requests.map(request => request.query)).toEqual(['shtus']);
    await act(async () => requests[0].resolve({ productSearchResults: [] }));
    expect(container.textContent).toContain('list.empty.noResults shtus');
    expect(correctionLink()).toBeUndefined();

    const candidate = requests.find(request => request.query === '노션');
    expect(candidate).toBeDefined();
    await act(async () => candidate!.resolve({ searchProducts: [{ ...product, name: '노션' }] }));

    expect(container.textContent).toContain('list.empty.noResults shtus');
    expect(correctionLink()?.getAttribute('href')).toBe('/ko/search/product?query=%EB%85%B8%EC%85%98');
  });

  it.each([
    ['shtus', '노션', 'Notion (노션)'],
    ['xhtm', '토스', '토스 (Toss)'],
    ['ㅜㅐ샤ㅐㅜ', 'notion', 'Notion (노션)'],
    ['ㅅㅐㄴㄴ', 'toss', '토스 (Toss)'],
    ['zkzkdhxhr', '카카오톡', '카카오 톡 (KakaoTalk)'],
  ])('offers the service registered under two names when %s is typed for %s', async (query, converted, name) => {
    await render(0, query);
    const candidate = requests.find(request => request.query === converted);
    await act(async () =>
      candidate!.resolve({
        searchProducts: [
          { ...product, id: 'p2', name: `${converted} 도구` },
          { ...product, name },
        ],
      })
    );

    expect(correctionLink()?.textContent).toBe(`list.empty.keyboardCorrection ${name}`);
    expect(correctionLink()?.getAttribute('href')).toBe(`/ko/search/product?query=${encodeURIComponent(name)}`);
  });

  it.each(['노션 캘린더', 'Notion Calendar (노션 캘린더)', '노션 (Notion) 위젯', '노션플러스 (Notion+)'])(
    'offers nothing when the converted query is only part of the name %s',
    async name => {
      await render(0, 'shtus');
      await act(async () =>
        requests.find(request => request.query === '노션')!.resolve({ searchProducts: [{ ...product, name }] })
      );

      expect(correctionLink()).toBeUndefined();
    }
  );

  it.each([
    ['display name', 'Figma', '/en/search/product?query=Figma'],
    ['part of a name', 'Figma Slides', undefined],
    ['failed lookup', undefined, undefined],
  ])('checks a correction on the English page against the names shown there: %s', async (_case, name, href) => {
    page.locale = 'en';
    await render(0, '랴흠');
    const candidate = requests.find(request => request.name === 'SearchProductNamesForKeyboardCorrection')!;
    expect(candidate.locale).toBe('en');
    await act(async () =>
      name ? candidate.resolve({ searchProducts: [{ ...product, name }] }) : candidate.reject(true)
    );
    expect(correctionLink()?.getAttribute('href')).toBe(href);
  });

  it.each(['no match', 'fuzzy match', 'lookup failure'])('keeps the original empty results after %s', async outcome => {
    await render(0, 'shtus');
    const candidate = requests.find(request => request.query === '노션');
    expect(candidate).toBeDefined();

    await act(async () => {
      if (outcome === 'lookup failure') candidate!.reject(true);
      else candidate!.resolve({ searchProducts: outcome === 'fuzzy match' ? [{ ...product, name: '노션 도구' }] : [] });
    });

    expectStaticResults();
    expect(correctionLink()).toBeUndefined();
  });

  it('shows a product search error without leaving the route or offering a correction', async () => {
    await start('shtus');
    const loggedError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await act(async () => requests[0].reject(true));
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('검색 결과를 불러오지 못했습니다.');
      expect(container.textContent).not.toContain('route failure');
      expect(container.textContent).not.toContain('list.empty.noResults');
      expect(requests.map(request => request.query)).toEqual(['shtus']);
      expect(correctionLink()).toBeUndefined();
    } finally {
      loggedError.mockRestore();
    }
  });

  it('distinguishes successful empty suggestions from loading and failure', async () => {
    await render();
    expectStaticResults();
    expect(requests.map(request => request.name)).toEqual([search, categories, trending]);
    await act(async () => {
      requests[1].resolve({ publicProductCategories: [] });
      requests[2].resolve({ rankedProducts: [] });
    });
    expect(container.textContent).toContain('list.empty.categoriesEmpty');
    expect(container.textContent).toContain('list.empty.trendingEmpty');
    expect(container.querySelector('button:not([type="submit"]), [role="alert"], output, [role="status"]')).toBeNull();
  });
});
