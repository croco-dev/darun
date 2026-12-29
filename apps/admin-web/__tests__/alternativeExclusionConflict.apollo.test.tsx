// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProductAlternativeManagement } from '../features/products/ProductDetailAlternativeSection/ProductAlternativeManagement';

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

it('다른 관리자가 먼저 제외한 서비스면 저장된 사유와 작성한 사유를 함께 보여 준다', async () => {
  const product = { __typename: 'Product', id: 'figma', name: 'Figma' };
  const exclusions: object[] = [];
  const message = '이미 다른 사유로 제외한 서비스입니다. 저장된 사유: 기능이 다름';
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'SetProductAlternativeExclusion') {
            observer.next({ errors: [{ message, extensions: { code: 'alternative-product/conflict' } }] });
          } else {
            observer.next({
              data: {
                tempProductBySlug: {
                  __typename: 'Product',
                  id: 'source',
                  alternativeManagement: {
                    __typename: 'ProductAlternativeManagement',
                    automatic: exclusions.length ? [] : [product],
                    exclusions: structuredClone(exclusions),
                  },
                },
              },
            });
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductAlternativeManagement slug="source" />
    </ApolloProvider>
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Figma 자동 대안에서 제외' }));
  const note = screen.getByLabelText<HTMLInputElement>(/제외 메모/);
  fireEvent.change(note, { target: { value: '가격대가 다름' } });
  exclusions.push({
    __typename: 'ProductAlternativeExclusion',
    alternativeProductId: 'figma',
    alternativeProductName: 'Figma',
    note: '기능이 다름',
  });
  fireEvent.submit(note.closest('form')!);

  const dialog = within(screen.getByRole('dialog', { name: '자동 대안에서 제외' }));
  expect((await dialog.findByRole('alert')).textContent).toBe(message);
  expect(note.value).toBe('가격대가 다름');
  await screen.findByRole('button', { name: 'Figma 자동 대안 제외 해제' });
  expect(screen.getByText('기능이 다름')).not.toBeNull();
  expect(screen.queryByText('자동 대안에서 제외했습니다.')).toBeNull();
});
