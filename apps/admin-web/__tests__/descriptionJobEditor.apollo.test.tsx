// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { useReplaceSearchParams } from '@darun/utils-router';
import { waitForEditorTeardown } from '@darun/utils-vitest-config/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { ProductDetailDescriptionSection } from '../features/products/ProductDetailDescriptionSection';

const address = vi.hoisted(() => ({
  query: '',
  listeners: new Set<() => void>(),
  answer: undefined as undefined | (() => void),
}));
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  const router = {
    replace: (url: string) => {
      address.query = url.split('?')[1] ?? '';
      address.listeners.forEach(listener => listener());
    },
    refresh: () => {},
  };
  const subscribe = (listener: () => void) => {
    address.listeners.add(listener);
    return () => address.listeners.delete(listener);
  };
  return {
    useRouter: () => router,
    usePathname: () => '/products/fixture',
    useParams: () => ({}),
    useSearchParams: () => {
      const query = useSyncExternalStore(subscribe, () => address.query);
      return useMemo(() => new URLSearchParams(query), [query]);
    },
  };
});
vi.mock('@darun/products-feature', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/products-feature')>()),
  ProductDescription: () => null,
  GenerateProductDescriptionButton: ({ onJobChange }: { onJobChange: (id: string) => void }) => (
    <button
      type="button"
      onClick={() => {
        address.answer = () => onJobChange('job-1');
      }}
    >
      소개 생성
    </button>
  ),
}));

afterAll(waitForEditorTeardown);
afterEach(cleanup);

function EditNameButton() {
  const replaceParams = useReplaceSearchParams();
  return (
    <button type="button" onClick={() => replaceParams(search => search.set('edit', 'description'))}>
      이름·요약 수정
    </button>
  );
}

it('소개 생성 응답이 늦게 와도 그 사이 연 편집기와 입력을 닫지 않는다', async () => {
  const content = {
    __typename: 'AdminProductContent',
    name: '서비스',
    summary: '요약',
    description: null,
    usageConditionsHtml: '',
  };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              adminProductContentDraft: {
                __typename: 'AdminProductContentDraftState',
                productId: 'product',
                enabled: true,
                revision: '1',
                current: content,
                draft: null,
              },
            },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <EditNameButton />
      <ProductDetailDescriptionSection slug="fixture" />
    </ApolloProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: '소개 생성' }));
  fireEvent.click(screen.getByRole('button', { name: '이름·요약 수정' }));
  fireEvent.change(await screen.findByLabelText('서비스 이름'), { target: { value: '입력 중인 이름' } });

  await act(async () => address.answer!());
  expect(screen.getByLabelText<HTMLInputElement>('서비스 이름').value).toBe('입력 중인 이름');
  expect(new URLSearchParams(address.query).get('descriptionJobId')).toBe('job-1');
  client.stop();
});
