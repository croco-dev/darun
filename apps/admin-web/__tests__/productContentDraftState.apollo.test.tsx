// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable, gql } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { useProductContentDraft } from '@darun/products-feature';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it } from 'vitest';
import { productContentReviewRefreshLink } from '../features/products/productContentReviewRefreshLink';

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function setup() {
  const server = { revision: '1', failing: false };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([
      productContentReviewRefreshLink,
      new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationType === 'mutation') {
              server.revision = '2';
              observer.next({ data: { updateProductTags: { __typename: 'UpdateProductTagsPayload' } } });
            } else if (server.failing) {
              observer.error(new Error('synthetic failure'));
              return;
            } else {
              observer.next({
                data: {
                  adminProductContentDraft: {
                    __typename: 'AdminProductContentDraftState',
                    productId: 'product',
                    enabled: true,
                    revision: server.revision,
                    current: {
                      __typename: 'AdminProductContent',
                      name: '서비스',
                      summary: '',
                      description: null,
                      usageConditionsHtml: '',
                    },
                    draft: null,
                  },
                },
              });
            }
            observer.complete();
          })
      ),
    ]),
  });
  clients.push(client);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApolloProvider client={client}>{children}</ApolloProvider>
  );
  return { server, client, open: () => renderHook(() => useProductContentDraft('fixture'), { wrapper }) };
}

const editTags = gql`
  mutation DraftStateFixtureEditTags {
    updateProductTags(slug: "fixture", input: { tagNames: [] }) {
      __typename
    }
  }
`;

it('같은 화면에서 상품을 고치면 수정본도 바뀐 원문 revision을 쓴다', async () => {
  const { client, open } = setup();
  const { result } = open();
  await waitFor(() => expect(result.current.state?.revision).toBe('1'));

  await act(async () => {
    await client.mutate({ mutation: editTags });
  });

  await waitFor(() => expect(result.current.state?.revision).toBe('2'));
});

it('다른 화면에서 고치고 돌아오면 최신 원문 revision을 다시 읽는다', async () => {
  const { server, open } = setup();
  const first = open();
  await waitFor(() => expect(first.result.current.state?.revision).toBe('1'));
  first.unmount();
  server.revision = '2';

  const { result } = open();

  await waitFor(() => expect(result.current.state?.revision).toBe('2'));
});

it('다시 읽지 못해도 열어 둔 수정본 편집기를 닫지 않는다', async () => {
  const { server, open } = setup();
  const { result } = open();
  await waitFor(() => expect(result.current.state?.revision).toBe('1'));
  server.failing = true;

  await act(async () => {
    await result.current.refetch().catch(() => {});
  });

  expect(result.current.error).toBeDefined();
  expect(result.current.state?.revision).toBe('1');
});
