import { ApolloClient, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import { ApolloProvider } from '@apollo/client/react';
// @vitest-environment jsdom
import { productMentionHref } from '@darun/magazines-shell/mentions';
import { MagazineContentPage } from '@darun/pages-shell';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import React, { Component, Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

vi.mock('@darun/ui-layout', () => ({
  Layout: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('next/image', () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
  }) => <img {...props} />,
}));
const { buildSchema } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof import('graphql');
const schema = buildSchema(readFileSync('../graphql-api/schema.graphql', 'utf8'));
const body =
  '<h2>Choosing a service</h2><p>Read the full analysis.</p><ul><li>First option</li><li>Second option</li></ul><ol><li>Compare</li></ol><a href="https://example.com/source">Original source</a><img src="/fixture.png" alt="Comparison diagram"><table><thead><tr><th>Plan</th><th>Price</th></tr></thead><tbody><tr><td>Starter</td><td>$12</td></tr></tbody></table>';

class Boundary extends Component<{ children: React.ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <div role="alert">{this.state.error.message}</div> : this.props.children;
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function show(
  content: string | null,
  locale: 'ko' | 'en' = 'ko',
  failure?: 'missing' | 'reject',
  featuredProducts: { id: string; name: string; slug: string; summary: string; logoUrl: string }[] = [],
  notice?: { publishedAt: string; changedAt: string; changeReason: string },
  citations: { title: string; url: string; relatedArticles: { title: string; slug: string }[] }[] = []
) {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new SchemaLink({
      schema,
      rootValue: {
        magazineBySlug: () => {
          if (failure === 'reject') throw new Error('fixture query unavailable');
          if (failure === 'missing') return null;
          return {
            id: 'magazine-fixture',
            title: 'Stored magazine',
            summary: 'Existing summary',
            content,
            backgroundImageUrl: '/cover.png',
            publishedAt: '2026-10-20T12:00:00.000Z',
            author: { id: 'writer', name: 'Ada' },
            citations,
            featuredProducts,
            ...notice,
          };
        },
      },
    }),
  });
  const mount = () =>
    act(async () =>
      render(
        <NextIntlClientProvider locale={locale} messages={locale === 'ko' ? ko : en} timeZone="Asia/Seoul">
          <ApolloProvider client={client}>
            <Boundary>
              <Suspense fallback={<p>Loading fixture</p>}>
                <MagazineContentPage params={{ slug: 'stored-magazine' }} title="Stored magazine" />
              </Suspense>
            </Boundary>
          </ApolloProvider>
        </NextIntlClientProvider>
      )
    );
  return { ...(await mount()), client, mount };
}

describe('published magazine reading', () => {
  it('원문 주소를 유지하고 같은 자료를 인용한 글의 현재 언어 HTML로 연결한다', async () => {
    const url = 'https://example.org/report?v=3';
    await show(body, 'en', undefined, [], undefined, [
      { title: 'Report', url, relatedArticles: [{ title: 'Peer', slug: 'design.md' }] },
    ]);
    const references = within(await screen.findByRole('region', { name: 'References' }));
    expect(references.getByRole('link', { name: 'Report' }).getAttribute('href')).toBe(url);
    expect(references.getByRole('link', { name: 'Peer' }).getAttribute('href')).toBe('/en/magazines/design%2Emd');
  });
  it.each([
    ['UTC', 'ko', '2026. 10. 11.', '2026. 10. 12.'],
    ['Asia/Seoul', 'ko', '2026. 10. 11.', '2026. 10. 12.'],
    ['America/Los_Angeles', 'en', 'Oct 11, 2026', 'Oct 12, 2026'],
  ] as const)(
    '%s 방문자에게도 한국 시각 자정 이후의 발행일과 변경일을 한국 날짜로 표시한다 (%s)',
    async (timeZone, locale, publishedDate, changedDate) => {
      vi.stubEnv('TZ', timeZone);
      const view = await show(body, locale, undefined, [], {
        publishedAt: '2026-10-10T15:10:00Z',
        changedAt: '2026-10-11T15:20:00Z',
        changeReason: '무료 플랜 변경',
      });
      await screen.findByText('무료 플랜 변경');
      const changed = view.container.querySelector<HTMLTimeElement>('aside time');
      expect(changed?.dateTime).toBe('2026-10-11T15:20:00Z');
      expect(changed?.textContent).toBe(changedDate);
      const published = view.container.querySelector('time[datetime="2026-10-10T15:10:00Z"]');
      expect(published?.textContent).toBe(publishedDate);
    }
  );
  it('queries and renders stored HTML structure without changing the existing header', async () => {
    const view = await show(body);
    const article = await screen.findByRole('article');
    expect(article.getAttribute('aria-label')).toBe('‘Stored magazine’ 본문');
    expect(
      within(article).getByRole('heading', {
        name: 'Choosing a service',
        level: 2,
      })
    ).toBeTruthy();
    expect(within(article).getByText('Read the full analysis.')).toBeTruthy();
    expect(within(article).getAllByRole('list')).toHaveLength(3);
    expect(within(article).getByRole('link', { name: 'Original source' }).getAttribute('href')).toBe(
      'https://example.com/source'
    );
    expect(within(article).getByRole('img', { name: 'Comparison diagram' }).getAttribute('src')).toBe('/fixture.png');
    expect(within(article).getByRole('columnheader', { name: 'Plan' })).toBeTruthy();
    expect(within(article).getByRole('cell', { name: '$12' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Stored magazine', level: 1 })).toBeTruthy();
    expect(screen.getByText('Existing summary')).toBeTruthy();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(view.container.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-20T12:00:00.000Z');
    expect(screen.queryByRole('region', { name: '이 글에서 소개하는 서비스' })).toBeNull();
  });

  it('본문 아래에 현재 서비스 정보와 언어에 맞는 주소를 저장 순서로 표시한다', async () => {
    await show(body, 'en', undefined, [
      {
        id: 'product-b',
        name: 'Current Beta',
        slug: 'new beta',
        summary: 'Beta summary',
        logoUrl: 'https://logos.example.invalid/beta.svg',
      },
      {
        id: 'product-a',
        name: 'Current Alpha',
        slug: 'new-alpha',
        summary: 'Alpha summary',
        logoUrl: 'https://logos.example.invalid/alpha.svg',
      },
    ]);
    const region = await screen.findByRole('region', { name: 'Services featured in this article' });
    expect(screen.getByRole('article').compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      within(region)
        .getAllByRole('link')
        .map(link => [link.textContent, link.getAttribute('href'), link.querySelector('img')?.getAttribute('src')])
    ).toEqual([
      ['Current BetaBeta summary', '/en/products/new%20beta?from=magazine', 'https://logos.example.invalid/beta.svg'],
      ['Current AlphaAlpha summary', '/en/products/new-alpha?from=magazine', 'https://logos.example.invalid/alpha.svg'],
    ]);
  });

  it('같은 Apollo 클라이언트에서 글을 다시 열면 삭제된 서비스를 표시하지 않는다', async () => {
    const products = [
      { id: 'product-a', name: 'Still published', slug: 'older-alpha', summary: '', logoUrl: '/alpha.svg' },
      { id: 'product-b', name: 'Withdrawn', slug: 'withdrawn-beta', summary: '', logoUrl: '/beta.svg' },
    ];
    const view = await show(body, 'en', undefined, products);
    try {
      await screen.findByRole('link', { name: /Withdrawn/ });
      view.unmount();
      await waitFor(() => expect(view.client.getObservableQueries().size).toBe(0));
      products[0] = { ...products[0], name: 'Current Alpha', slug: 'current-alpha' };
      products.pop();
      await view.mount();
      const link = await screen.findByRole('link', { name: /Current Alpha/ });
      expect(link.getAttribute('href')).toBe('/en/products/current-alpha?from=magazine');
      expect(screen.queryByRole('link', { name: /Withdrawn/ })).toBeNull();
    } finally {
      view.client.stop();
    }
  });

  it.each(['ko', 'en'] as const)('localizes the empty article and interpolates its title in %s', async locale => {
    await show(null, locale);
    const article = await screen.findByRole('article');
    expect(article.getAttribute('aria-label')).toBe(
      locale === 'ko' ? '‘Stored magazine’ 본문' : '‘Stored magazine’ article'
    );
    expect(
      within(article).getByText(locale === 'ko' ? '아직 본문이 없습니다.' : 'This article has no body yet.')
    ).toBeTruthy();
    expect(screen.getByText('Existing summary')).toBeTruthy();
  });

  it('links duplicate headings to their own sections without trusting IDs in the article HTML', async () => {
    await show(
      '<p id="magazine-section-legacy-1">Unrelated paragraph</p>' +
        '<h2>Same <em>title</em></h2><p>First section</p>' +
        '<h3>Same title</h3><p>Second section</p><h2><br></h2>',
      'en'
    );
    const contents = screen.getByRole('navigation', { name: 'Contents' });
    const links = within(contents).getAllByRole('link', { name: 'Same title' });
    const headings = screen.getAllByRole('heading', { name: 'Same title' });
    const fragments = links.map(link => link.getAttribute('href'));
    expect(new Set(fragments).size).toBe(2);
    expect(fragments).toEqual(headings.map(heading => `#${heading.id}`));
    expect(headings[0].id).toMatch(/^magazine-section-legacy-[a-f0-9]{16}-1$/);
    expect(document.getElementById('magazine-section-legacy-1')).toBeNull();
    expect(headings[1].getAttribute('tabindex')).toBe('-1');
    expect(screen.getAllByRole('link', { name: 'Back to contents' })[1].getAttribute('href')).toBe(
      '#magazine-contents'
    );
  });

  it('keeps a saved fragment after inserting a section and leaves deleted fragments unused', async () => {
    await show(
      '<h2 data-section-id="83bc019a-4931-4688-b6d9-03e8ac33c265">New section</h2>' +
        '<h2 data-section-id="legacy-0123456789abcdef-2">Remaining section</h2><p>Original second section</p>'
    );
    const link = screen.getByRole('link', { name: 'Remaining section' });
    expect(link.getAttribute('href')).toBe('#magazine-section-legacy-0123456789abcdef-2');
    expect(document.getElementById('magazine-section-legacy-0123456789abcdef-1')).toBeNull();
  });

  it('does not assign a saved fragment when stored headings claim it more than once', async () => {
    await show(
      '<h2 data-section-id="legacy-0123456789abcdef-1">First section</h2>' +
        '<h2 data-section-id="legacy-0123456789abcdef-1">Second section</h2><h2>Unassigned section</h2>'
    );
    expect(document.getElementById('magazine-section-legacy-0123456789abcdef-1')).toBeNull();
    expect(screen.queryByRole('navigation', { name: '목차' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Second section' })).toBeTruthy();
  });

  it.each(['setup', 'darun-product-setup'])('preserves the existing heading fragment #%s', async id => {
    await show(`<p><a href="#${id}">Jump to setup</a></p><h2 id="${id}">Setup</h2>`);
    const legacyLink = screen.getByRole('link', { name: 'Jump to setup' });
    const contentsLink = screen.getByRole('link', { name: 'Setup' });
    const legacyTarget = document.getElementById(legacyLink.getAttribute('href')!.slice(1));
    const contentsTarget = document.getElementById(contentsLink.getAttribute('href')!.slice(1));
    expect(contentsTarget).toBe(screen.getByRole('heading', { name: 'Setup' }));
    expect(legacyTarget).not.toBeNull();
    expect(contentsTarget?.contains(legacyTarget)).toBe(true);
  });

  it('does not reuse fragments if an older editor saves changed HTML without IDs', async () => {
    const legacy = '<h2>Original section</h2><p>Original text</p>';
    const original = await show(legacy);
    const fragment = screen.getByRole('link', { name: 'Original section' }).getAttribute('href')!;
    original.unmount();
    original.client.stop();

    await show('<h2>Inserted section</h2><p>New text</p>' + legacy);
    expect(document.getElementById(fragment.slice(1))).toBeNull();
    const inserted = screen.getByRole('link', { name: 'Inserted section' });
    expect(inserted.getAttribute('href')).not.toBe(fragment);
  });

  it('omits the contents for an article without any named sections', async () => {
    await show(
      '<p>Article text</p><h2><br></h2><h2 hidden>Archived section</h2>' +
        '<div hidden><h2>Unreleased section</h2></div>'
    );
    expect(screen.queryByRole('navigation', { name: '목차' })).toBeNull();
    expect(screen.getByText('Article text')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '목차로 돌아가기' })).toBeNull();
  });

  it('removes executable HTML while preserving safe article content', async () => {
    await show(
      body +
        '<script>window.magazineXss = 1</script><img src="x" onerror="window.magazineXss = 2"><a href="javascript:alert(1)">Unsafe link</a><iframe src="https://example.com"></iframe>'
    );
    const article = await screen.findByRole('article');
    expect(article.querySelector('script, iframe, [onerror]')).toBeNull();
    expect(within(article).getByText('Unsafe link').getAttribute('href')).toBeNull();
    expect(within(article).getByRole('heading', { name: 'Choosing a service' })).toBeTruthy();
  });

  it.each(['missing', 'reject'] as const)('keeps %s separate from a magazine with an empty body', async failure => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await show(null, 'ko', failure);
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain(
        failure === 'missing' ? 'NEXT_HTTP_ERROR_FALLBACK;404' : 'fixture query unavailable'
      );
      expect(screen.queryByRole('article')).toBeNull();
      expect(screen.queryByText('아직 본문이 없습니다.')).toBeNull();
    } finally {
      errors.mockRestore();
    }
  });
});

it('resolves identical mentions by ID and leaves withdrawn mentions readable', async () => {
  await show(
    `<p><a href="${productMentionHref('magazine-fixture', 'b')}">같은 이름</a>과 <a href="${productMentionHref('magazine-fixture', 'a')}">같은 이름</a>, <a href="${productMentionHref('magazine-fixture', 'gone')}">이전 서비스</a></p>`,
    'ko',
    undefined,
    [
      { id: 'a', name: '첫 서비스', slug: 'first', summary: '첫 요약', logoUrl: '' },
      { id: 'b', name: '새 이름', slug: 'new path', summary: '두 번째 요약', logoUrl: '' },
    ]
  );
  const article = await screen.findByRole('article');
  expect(
    within(article)
      .getAllByRole('link')
      .map(link => link.getAttribute('href'))
  ).toEqual(['/ko/products/new%20path?from=magazine', '/ko/products/first?from=magazine']);
  expect(article.textContent).toContain('같은 이름과 같은 이름, 이전 서비스');
});

describe('service mention preview', () => {
  const prototype = HTMLDialogElement.prototype;
  const original = Object.getOwnPropertyDescriptors(prototype);
  beforeEach(() => {
    prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  // jsdom does not implement modal dialogs, so the stand-ins are removed again when it had none.
  afterEach(() => {
    for (const name of ['showModal', 'close'] as const) {
      if (original[name]) Object.defineProperty(prototype, name, original[name]);
      else Reflect.deleteProperty(prototype, name);
    }
  });

  it('opens a dialog named after the service with the details link as the main action and returns focus on close', async () => {
    await show(`<p><a href="${productMentionHref('magazine-fixture', 'a')}">언급 링크</a></p>`, 'ko', undefined, [
      { id: 'a', name: '첫 서비스', slug: 'first', summary: '첫 요약', logoUrl: '' },
    ]);
    const mention = within(await screen.findByRole('article')).getByRole('link', { name: '언급 링크' });

    await act(async () => mention.click());

    const dialog = screen.getByRole('dialog', { name: '첫 서비스' });
    expect(within(dialog).getByText('첫 요약')).toBeTruthy();
    const details = within(dialog).getByRole('link', { name: '서비스 상세 보기' });
    expect(details.getAttribute('href')).toBe('/ko/products/first?from=magazine');
    expect(details.className).toContain('bg-dark-900');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: '닫기' }));

    await act(async () => within(dialog).getByRole('button', { name: '닫기' }).click());

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(mention);
  });
});
