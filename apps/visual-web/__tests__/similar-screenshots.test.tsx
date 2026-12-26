// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { layoutFeatures, similarity } from '../features/screenshots/layoutSimilarity';
import { SimilarScreenshots } from '../features/screenshots/SimilarScreenshots';

vi.mock('../features/screenshots/layoutSimilarity', async importOriginal => ({
  ...(await importOriginal<typeof import('../features/screenshots/layoutSimilarity')>()),
  readLayout: async (blob: Blob) => {
    if (!blob.size) throw Error('broken image');
    return blob.type === 'image/webp' ? new Float32Array([0, 1]) : new Float32Array([1, 0]);
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('prefers matching layout over matching colors and text length', () => {
  function fixture(vertical: boolean, color: number[], textWidth: number) {
    const pixels = new Uint8ClampedArray(64 * 64 * 4).fill(255);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const axis = vertical ? x : y;
        if ((axis >= 13 && axis < 28) || (axis >= 50 && axis < 58) || (y === 5 && x < textWidth))
          pixels.set(color, (y * 64 + x) * 4);
      }
    return layoutFeatures(pixels);
  }
  const ink = [30, 18, 20];
  const ref = fixture(false, ink, 27);
  const different = fixture(true, ink, 27);
  for (const matching of [
    fixture(false, ink, 15),
    fixture(false, [18, 120, 230], 27),
    fixture(false, [18, 120, 230], 15),
  ]) {
    expect(similarity(ref, matching)).toBeGreaterThan(similarity(ref, different));
  }
});

it('recovers from invalid input, ranks across pages and drops withdrawn results on a fresh search', async () => {
  let published = true;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const id = operation.variables.after ? 'second' : 'first';
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: published ? 2 : 1,
                edges: [{ node: { id, title: id, imageUrl: '/' + id, product: { id, name: 'App ' + id, slug: id } } }],
                pageInfo: { hasNextPage: published && id === 'first', endCursor: id },
              },
            },
          });
          observer.complete();
        })
    ),
  });
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true,
    blob: async () => new Blob(['screen'], { type: url === '/first' ? 'image/webp' : 'image/png' }),
  }));
  render(
    <ApolloProvider client={client}>
      <SimilarScreenshots />
    </ApolloProvider>
  );
  const choose = (parts: string[]) =>
    fireEvent.change(screen.getByLabelText('이미지 선택'), {
      target: { files: [new File(parts, 'ref.png', { type: 'image/png' })] },
    });
  choose([]);
  await screen.findByText(/읽을 수 없어요/);
  choose(['ref']);
  await screen.findByText(/순서로 2개/);
  expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual([
    '/screenshots/second',
    '/screenshots/first',
  ]);
  published = false;
  choose(['ref']);
  await screen.findByText(/순서로 1개/);
  expect(screen.queryByText('App second')).toBeNull();
  client.stop();
});

it('searches with an image pasted on the page but leaves a paste into a text field alone', async () => {
  const fetchImage = vi.fn();
  vi.stubGlobal('fetch', fetchImage);
  const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });
  render(
    <ApolloProvider client={client}>
      <input aria-label="검색어" />
      <SimilarScreenshots />
    </ApolloProvider>
  );
  const pasteImage = (target: EventTarget) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [new File(['x'], 'shot.gif', { type: 'image/gif' })] },
    });
    target.dispatchEvent(event);
    return event;
  };
  const intoField = pasteImage(screen.getByLabelText('검색어'));
  expect(intoField.defaultPrevented).toBe(false);
  expect(screen.queryByText(/10MB 이하/)).toBeNull();
  const intoFilePicker = pasteImage(screen.getByLabelText('이미지 선택'));
  expect(intoFilePicker.defaultPrevented).toBe(true);
  const onPage = pasteImage(document.body);
  expect(onPage.defaultPrevented).toBe(true);
  await screen.findByText(/10MB 이하/);
  client.stop();
});

it('searches with an image dropped on the drop area', async () => {
  const client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });
  render(
    <ApolloProvider client={client}>
      <SimilarScreenshots />
    </ApolloProvider>
  );
  fireEvent.drop(screen.getByLabelText('이미지 선택').closest('label') ?? document.body, {
    dataTransfer: { files: [new File(['x'], 'shot.gif', { type: 'image/gif' })] },
  });
  await screen.findByText(/10MB 이하/);
  client.stop();
});

it('keeps the screens already compared when a later page cannot be loaded', async () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.variables.after) {
            observer.error(new Error('page unavailable'));
            return;
          }
          const product = { id: 'app', name: 'App', slug: 'app' };
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: 2,
                edges: [{ node: { id: 'first', title: 'first', imageUrl: '/first', product } }],
                pageInfo: { hasNextPage: true, endCursor: 'first' },
              },
            },
          });
          observer.complete();
        })
    ),
  });
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['screen'], { type: 'image/png' }) }));
  render(
    <ApolloProvider client={client}>
      <SimilarScreenshots />
    </ApolloProvider>
  );
  fireEvent.change(screen.getByLabelText('이미지 선택'), {
    target: { files: [new File(['ref'], 'ref.png', { type: 'image/png' })] },
  });
  await screen.findByText(/1개까지만 비교했어요/);
  expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/screenshots/first']);
  client.stop();
});

it('keeps the last results after opening one and coming back, and says when the comparison was cut short', async () => {
  let releaseSecondPage = () => {};
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const id = operation.variables.after ? 'second' : 'first';
          const respond = () => {
            const product = { id: 'app', name: 'App', slug: 'app' };
            observer.next({
              data: {
                visualScreenshots: {
                  totalCount: 2,
                  edges: [{ node: { id, title: id, imageUrl: '/' + id, product } }],
                  pageInfo: { hasNextPage: id === 'first', endCursor: id },
                },
              },
            });
            observer.complete();
          };
          if (id === 'second') releaseSecondPage = respond;
          else respond();
        })
    ),
  });
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true,
    blob: async () => new Blob(['screen'], { type: url === '/first' ? 'image/webp' : 'image/png' }),
  }));
  const open = () =>
    render(
      <ApolloProvider client={client}>
        <SimilarScreenshots />
      </ApolloProvider>
    );
  const choose = (type = 'image/png') =>
    fireEvent.change(screen.getByLabelText('이미지 선택'), {
      target: { files: [new File(['ref'], 'ref', { type })] },
    });
  const resultPaths = () => screen.queryAllByRole('link').map(link => link.getAttribute('href'));

  const interrupted = open();
  choose();
  await screen.findByRole('link');
  interrupted.unmount();
  const resumed = open();
  expect(resultPaths()).toEqual(['/screenshots/first']);
  expect(screen.getByRole('status').textContent).toContain('비교가 끝나기 전에 나가서');

  choose();
  await screen.findByRole('link');
  await act(async () => releaseSecondPage());
  await screen.findByText(/순서로 2개/);
  resumed.unmount();
  const finished = open();
  expect(resultPaths()).toEqual(['/screenshots/second', '/screenshots/first']);
  expect(screen.getByRole('status').textContent).toContain('순서로 2개');

  choose('image/gif');
  await screen.findByText(/10MB 이하/);
  expect(resultPaths()).toEqual([]);
  finished.unmount();
  open();
  expect(resultPaths()).toEqual([]);
  client.stop();
});
