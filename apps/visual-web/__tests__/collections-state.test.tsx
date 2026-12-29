// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { ToastProvider } from '@darun/ui';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Collections } from '../features/collections/Collections';
import type * as CollectionStore from '../features/collections/collectionStore';

const store = vi.hoisted(() => ({
  snapshot: { collections: [] as CollectionStore.NamedCollection[], storageError: null as string | null },
  remove: vi.fn<typeof CollectionStore.removeFromCollection>(),
}));
vi.mock('../features/collections/collectionStore', async importOriginal => ({
  ...(await importOriginal<typeof CollectionStore>()),
  useCollections: () => store.snapshot,
  removeFromCollection: store.remove,
}));

afterEach(cleanup);

it('shows unreadable storage as an error without the empty collection browse action', () => {
  store.snapshot = { collections: [], storageError: '저장 데이터를 읽을 수 없습니다.' };
  const html = renderToStaticMarkup(createElement(Collections));
  expect(html).toContain('role="alert"');
  expect(html).not.toContain('href="/"');
});

describe('담은 뒤 공개 상태가 달라진 항목', () => {
  const items: CollectionStore.SavedItem[] = [
    {
      kind: 'screenshot',
      id: 'screen/1',
      title: '송금 화면',
      imageUrl: '/screen.png',
      href: '/screenshots/screen%2F1',
      productName: '토스',
      memo: '금액 입력 참고',
    },
    {
      kind: 'flow',
      id: 'flow-1',
      title: '가입 플로우',
      imageUrl: '/flow.png',
      href: '/flows/flow-1',
      productName: '토스',
      memo: '단계 수 참고',
    },
    {
      kind: 'app',
      id: 'product-1',
      title: '토스',
      imageUrl: '/logo.png',
      href: '/apps/toss%20app',
      productName: '토스',
      memo: '첫 화면 참고',
    },
  ];
  const UNAVAILABLE = '삭제되었거나 비공개로 바뀌어 지금은 볼 수 없어요.';

  async function open(respond: (variables: Record<string, unknown>) => { data: unknown } | { errors: unknown[] }) {
    store.snapshot = {
      collections: [{ id: 'c', name: '참고', createdAt: 1, items }],
      storageError: null,
    };
    const requested: Record<string, unknown>[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            requested.push(operation.variables);
            observer.next(respond(operation.variables) as ApolloLink.Result);
            observer.complete();
          })
      ),
    });
    await act(async () => {
      render(
        <ApolloProvider client={client}>
          <ToastProvider>
            <Collections />
          </ToastProvider>
        </ApolloProvider>
      );
    });
    client.stop();
    return requested;
  }
  const field = ({ isScreenshot, isFlow }: Record<string, unknown>) =>
    isScreenshot ? 'visualScreenshot' : isFlow ? 'visualFlow' : 'productBySlug';
  const card = (memo: string) => within(screen.getByText(memo).closest('li')!);

  it('볼 수 없다고 알리고 링크를 막되 메모와 빼기는 남긴다', async () => {
    const requested = await open(variables => ({ data: { [field(variables)]: null } }));
    expect(requested.map(({ id }) => id)).toEqual(['screen/1', 'flow-1', 'toss app']);
    for (const { memo, title } of items) {
      expect(card(memo!).getByText(UNAVAILABLE)).toBeTruthy();
      expect(card(memo!).queryByRole('link')).toBeNull();
      expect(card(memo!).getByText(title)).toBeTruthy();
    }
    store.remove.mockResolvedValue({ status: 'removed', item: items[0], position: 0 });
    await act(async () => fireEvent.click(card(items[0].memo!).getByLabelText('송금 화면 항목을 컬렉션에서 제거')));
    expect(store.remove).toHaveBeenCalledExactlyOnceWith('c', 'screenshot', 'screen/1');
  });

  it('공개된 항목은 지금처럼 상세로 연결한다', async () => {
    await open(variables => ({ data: { [field(variables)]: { __typename: 'Any', id: 'public' } } }));
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    for (const { memo, href } of items) {
      expect(card(memo!).getByRole('link').getAttribute('href')).toBe(href);
    }
  });

  it('공개 여부를 확인하지 못하면 볼 수 없다고 단정하지 않는다', async () => {
    await open(variables => ({ data: { [field(variables)]: null }, errors: [{ message: '일시적인 오류' }] }));
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    for (const { memo, href } of items) {
      expect(card(memo!).getByRole('link').getAttribute('href')).toBe(href);
    }
  });

  it('앱 아이콘을 불러오지 못하면 깨진 이미지 대신 앱 이름의 첫 글자를 보여 준다', async () => {
    await open(variables => ({ data: { [field(variables)]: { __typename: 'Any', id: 'public' } } }));
    const app = screen.getByText('첫 화면 참고').closest('li')!;
    fireEvent.error(app.querySelector('img')!);
    expect(app.querySelector('img')).toBeNull();
    expect(app.querySelector('[data-logo-fallback]')?.textContent).toBe('토');
  });
});
