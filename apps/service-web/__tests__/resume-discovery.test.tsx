// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import { ApolloProvider } from '@apollo/client/react';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RecordView, ResumeDiscovery, useSavedCategory } from '../app/ResumeDiscovery';
import ko from '../messages/ko.json';

const { buildSchema } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
const schema = buildSchema(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../graphql-api/schema.graphql'), 'utf8')
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
});

function blockStorage() {
  const refuse = () => {
    throw new DOMException('Storage is blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
}

async function renderHome(history: string[], product: (args: { id: string }) => unknown) {
  localStorage.setItem('darun.recentProducts.v1', JSON.stringify(history));
  return showHome(product);
}

async function showHome(product: (args: { id: string }) => unknown) {
  const requests: string[] = [];
  const productCalls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink((operation, forward) => {
      requests.push(operation.operationName ?? '');
      return forward(operation);
    }).concat(
      new SchemaLink({
        schema,
        validate: true,
        rootValue: {
          product: (args: { id: string }) => {
            productCalls.push(args.id);
            return product(args);
          },
        },
      })
    ),
  });
  container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <ApolloProvider client={client}>
        <NextIntlClientProvider locale="ko" messages={ko} timeZone="Asia/Seoul">
          <ResumeDiscovery />
        </NextIntlClientProvider>
      </ApolloProvider>
    );
  });
  await act(() => new Promise(resolve => setTimeout(resolve, 0)));
  return { requests, productCalls, view: container };
}

const publicProduct = ({ id }: { id: string }) =>
  id === 'hidden' ? null : { id, slug: `slug-${id}`, name: `Public ${id}` };

describe('recently viewed services on the home page', () => {
  it('reads every stored service in a single request', async () => {
    const ids = ['a', 'hidden', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const { requests, productCalls, view } = await renderHome(ids, publicProduct);

    expect(requests).toEqual(['RecentlyViewedProducts']);
    expect(productCalls).toEqual(ids);
    expect([...view.querySelectorAll('ul a')].map(link => link.textContent)).toEqual(
      ids.filter(id => id !== 'hidden').map(id => `Public ${id}`)
    );
    expect(view.querySelector('a')?.getAttribute('href')).toBe('/ko/products/slug-a?from=resume');
  });

  it('asks only for the stored slots when the history is short', async () => {
    const { productCalls } = await renderHome(['a', 'b'], publicProduct);

    expect(productCalls).toEqual(['a', 'b']);
  });

  it('still clears the whole history when no stored service is public any more', async () => {
    const category = { slug: 'design', labelKo: '디자인', labelEn: 'Design', checked: 1 };
    localStorage.setItem('darun.savedCategories.v1', JSON.stringify([category]));
    const { view } = await renderHome(['hidden', 'gone'], () => null);

    expect(view.querySelector('h2')?.textContent).toBe('최근 본 서비스');
    expect(view.textContent).toContain(ko.ResumeDiscovery.history.notPublic);
    expect(view.textContent).not.toMatch(/hidden|gone/);
    expect([...view.querySelectorAll('a')].map(link => link.textContent)).toEqual(['디자인']);
    const clear = [...view.querySelectorAll('button')].find(button => button.textContent === '기록 전체 삭제');
    await act(async () => clear?.click());
    expect(view.textContent).not.toContain('최근 본 서비스');
    expect(JSON.parse(localStorage.getItem('darun.savedCategories.v1') ?? '[]')).toEqual([category]);

    act(() => root?.unmount());
    view.remove();
    const { view: republished, productCalls } = await showHome(({ id }) => ({ id, slug: id, name: `Public ${id}` }));
    expect(productCalls).toEqual([]);
    expect(republished.textContent).not.toContain('최근 본 서비스');
  });

  it('waits for the answer before it says that no stored service is public', async () => {
    const answer = Promise.withResolvers<null>();
    const { view } = await renderHome(['hidden'], () => answer.promise);
    expect(view.innerHTML).toBe('');

    await act(async () => {
      answer.resolve(null);
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(view.textContent).toContain(ko.ResumeDiscovery.history.notPublic);
  });

  it('removes one record without asking again and names the service in the visible action', async () => {
    const { requests, view } = await renderHome(['a', 'b'], publicProduct);
    const remove = view.querySelector<HTMLButtonElement>('button[aria-label="Public a 기록 삭제"]');

    expect(remove?.textContent).toBe('삭제');
    expect(remove?.getAttribute('aria-label')).toContain(remove?.textContent ?? '');
    await act(async () => remove?.click());

    expect([...view.querySelectorAll('ul a')].map(link => link.textContent)).toEqual(['Public b']);
    expect(JSON.parse(localStorage.getItem('darun.recentProducts.v1') ?? '[]')).toEqual(['b']);
    expect(requests).toEqual(['RecentlyViewedProducts']);
  });

  it.each([
    ['a', 'b'],
    ['b', 'a'],
  ])('moves focus to the neighbouring record after removing %s', async (removed, next) => {
    const { view } = await renderHome(['a', 'b'], publicProduct);
    const button = (id: string) => view.querySelector<HTMLButtonElement>(`button[aria-label="Public ${id} 기록 삭제"]`);
    button(removed)?.focus();
    await act(async () => button(removed)?.click());

    expect(button(removed)).toBeNull();
    expect(document.activeElement).toBe(button(next));
  });

  it('keeps the heading with a retry when the services cannot be read', async () => {
    const { view } = await renderHome(['a'], () => {
      throw new Error('unavailable');
    });

    expect(view.querySelector('h2')?.textContent).toBe('최근 본 서비스');
    expect(view.textContent).toContain('최근 본 서비스를 불러오지 못했습니다.');
    expect([...view.querySelectorAll('button')].map(button => button.textContent)).toContain('다시 시도');
  });
});

describe('device records that cannot be read', () => {
  it('shows no records section on the home page when the browser blocks storage', async () => {
    blockStorage();
    const { view } = await showHome(publicProduct);

    expect(view.innerHTML).toBe('');
  });

  it.each([
    ['darun.recentProducts.v1', '{broken'],
    ['darun.recentProducts.v1', '{"id":"a"}'],
    ['darun.savedCategories.v1', '{broken'],
  ])('shows no records section on the home page when %s holds %s', async (key, value) => {
    localStorage.setItem(key, value);
    const { view } = await showHome(publicProduct);

    expect(view.innerHTML).toBe('');
    expect(localStorage.getItem(key)).toBe(value);
  });

  it.each(['{broken', '{"id":"a"}'])('starts the history again from the next service when it holds %s', async value => {
    localStorage.setItem('darun.recentProducts.v1', value);
    container = document.body.appendChild(document.createElement('main'));
    root = createRoot(container);
    await act(async () => root!.render(<RecordView id="b" />));

    expect(JSON.parse(localStorage.getItem('darun.recentProducts.v1') ?? '')).toEqual(['b']);
  });

  it('says so where the visitor clears the history and the browser refuses', async () => {
    const { view } = await renderHome(['a'], publicProduct);
    blockStorage();
    const clear = [...view.querySelectorAll('button')].find(button => button.textContent === '기록 전체 삭제');
    await act(async () => clear?.click());

    expect(view.textContent).toContain(ko.ResumeDiscovery.storageFailed);
    expect(view.textContent).toContain('Public a');
  });

  it.each([
    ['the browser blocks storage', blockStorage],
    ['the saved list cannot be read', () => localStorage.setItem('darun.savedCategories.v1', '{broken')],
  ])('reports a category that could not be saved only after the press when %s', async (_when, breakStorage) => {
    breakStorage();
    container = document.body.appendChild(document.createElement('main'));
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <NextIntlClientProvider locale="ko" messages={ko} timeZone="Asia/Seoul">
          <SavedCategoryControls />
        </NextIntlClientProvider>
      )
    );
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await act(async () => container!.querySelector('button')!.click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(ko.ResumeDiscovery.savedCategory.failed);

    vi.restoreAllMocks();
    expect(localStorage.getItem('darun.savedCategories.v1') ?? '').not.toContain('design');
  });
});

function SavedCategoryControls() {
  return useSavedCategory({ slug: 'design', labelKo: '디자인', labelEn: 'Design' }, 'ko').controls;
}

it('keeps focus on the save action after a category is unsaved', async () => {
  container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <NextIntlClientProvider locale="ko" messages={ko} timeZone="Asia/Seoul">
        <SavedCategoryControls />
      </NextIntlClientProvider>
    )
  );
  const save = container.querySelector('button')!;
  await act(async () => save.click());
  const unsave = [...container.querySelectorAll('button')].at(-1)!;
  expect(unsave.textContent).toBe(ko.ResumeDiscovery.savedCategory.unsave);
  unsave.focus();
  await act(async () => unsave.click());
  expect(container.querySelectorAll('button')).toHaveLength(1);
  expect(document.activeElement).toBe(save);
});
