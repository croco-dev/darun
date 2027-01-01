// @vitest-environment jsdom
import { ApolloClient, ApolloLink, gql, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PublishProductButton } from '../../../libs/products/feature/src/PublishProductButton/PublishProductButton';
import { productContentReviewRefreshLink } from '../features/products/productContentReviewRefreshLink';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

const saveCategories = gql`
  mutation FixtureSaveCategories {
    updateProductCategories(slug: "sample", input: { categoryIds: ["tools"], expectedCategoryIds: [] }) {
      __typename
    }
  }
`;

type ReviewRead = { succeed: () => void; fail: () => void };

async function openReview() {
  const product = { revision: 1, hasCategory: false, publishedAt: null as string | null };
  const reads: ReviewRead[] = [];
  const publishTokens: unknown[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([
      productContentReviewRefreshLink,
      new ApolloLink(
        operation =>
          new Observable(observer => {
            const reply = (data: Record<string, unknown>) => {
              observer.next({ data });
              observer.complete();
            };
            const id = 'product-1';
            switch (operation.operationName) {
              case 'AdminProductPublishReviewOnProductPublishReview':
                reads.push({
                  succeed: () =>
                    reply({
                      adminProductPublishReview: {
                        __typename: 'AdminProductPublishReview',
                        id,
                        publishedAt: product.publishedAt,
                        reviewToken: `token-${product.revision}`,
                        hasName: true,
                        hasSummary: true,
                        hasDescription: true,
                        hasCategory: product.hasCategory,
                        hasLogo: true,
                        hasScreenshot: true,
                        officialLinkStatus: 'READY',
                        translation: null,
                      },
                    }),
                  fail: () => observer.error(new Error('synthetic review failure')),
                });
                break;
              case 'TempProductOnPublishProductButton':
                reply({ tempProductBySlug: { __typename: 'Product', id, publishedAt: product.publishedAt } });
                break;
              case 'FixtureSaveCategories':
                product.revision += 1;
                product.hasCategory = true;
                reply({ updateProductCategories: { __typename: 'UpdateProductCategoriesPayload' } });
                break;
              default: {
                const { reviewToken } = operation.variables.input;
                publishTokens.push(reviewToken);
                if (reviewToken !== `token-${product.revision}`) {
                  observer.next({
                    errors: [{ message: 'changed', extensions: { code: 'product/publish-review-changed' } }],
                  });
                  observer.complete();
                  return;
                }
                product.publishedAt = '2026-12-30T00:00:00.000Z';
                reply({
                  publishProduct: {
                    __typename: 'PublishProductPayload',
                    product: { __typename: 'Product', id, publishedAt: product.publishedAt },
                  },
                });
              }
            }
          })
      ),
    ]),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <PublishProductButton slug="sample" />
    </ApolloProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: '발행 전 확인' }));
  await waitFor(() => expect(reads).toHaveLength(1));
  await act(async () => reads[0]!.succeed());
  await screen.findByText('미입력');
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
  const save = async () => {
    const readsBeforeSave = reads.length;
    await act(async () => {
      await client.mutate({ mutation: saveCategories });
    });
    await waitFor(() => expect(reads).toHaveLength(readsBeforeSave + 1));
  };
  return { product, reads, publishTokens, button, save };
}

it('발행 전 확인을 연 채 카테고리를 저장하면 확인을 다시 읽고 한 번에 발행한다', async () => {
  const { reads, publishTokens, button, save } = await openReview();
  await save();
  await waitFor(() => expect(button('서비스 발행').disabled).toBe(true));
  fireEvent.click(button('서비스 발행'));
  expect(publishTokens).toEqual([]);

  await act(async () => reads[1]!.succeed());
  await waitFor(() => expect(button('서비스 발행').disabled).toBe(false));
  expect(screen.queryByText('미입력')).toBeNull();
  fireEvent.click(button('서비스 발행'));
  await waitFor(() => expect(screen.queryByRole('region', { name: '서비스 발행' })).toBeNull());
  expect(publishTokens).toEqual(['token-2']);
});

it('저장 뒤 확인을 다시 읽지 못하면 옛 결과로 발행하지 않고 다시 확인할 수 있게 한다', async () => {
  const { reads, publishTokens, button, save } = await openReview();
  await save();
  await act(async () => reads[1]!.fail());

  await waitFor(() => expect(button('다시 확인').disabled).toBe(false));
  expect(button('서비스 발행').disabled).toBe(true);
  fireEvent.click(button('서비스 발행'));
  expect(publishTokens).toEqual([]);

  fireEvent.click(button('다시 확인'));
  await waitFor(() => expect(reads).toHaveLength(3));
  await act(async () => reads[2]!.succeed());
  await waitFor(() => expect(button('서비스 발행').disabled).toBe(false));
});

it('확인을 마지막으로 읽은 뒤 다른 탭에서 바뀌었으면 발행이 거절되고 다시 확인하게 한다', async () => {
  const { product, reads, publishTokens, button, save } = await openReview();
  await save();
  await act(async () => reads[1]!.succeed());
  await waitFor(() => expect(button('서비스 발행').disabled).toBe(false));

  product.revision += 1;
  fireEvent.click(button('서비스 발행'));
  await screen.findByText(/검토 이후 서비스 정보가 바뀌었습니다/);
  expect(publishTokens).toEqual(['token-2']);
  expect(button('서비스 발행').disabled).toBe(true);
  expect(product.publishedAt).toBeNull();
});

it('발행이 거절된 뒤 같은 화면에서 저장하면 새로 읽은 확인으로 바로 발행한다', async () => {
  const { product, reads, publishTokens, button, save } = await openReview();
  product.revision += 1;
  fireEvent.click(button('서비스 발행'));
  await screen.findByText(/검토 이후 서비스 정보가 바뀌었습니다/);

  await save();
  expect(button('서비스 발행').disabled).toBe(true);
  await act(async () => reads[1]!.succeed());
  await waitFor(() => expect(button('서비스 발행').disabled).toBe(false));
  expect(screen.queryByText(/검토 이후 서비스 정보가 바뀌었습니다/)).toBeNull();
  fireEvent.click(button('서비스 발행'));
  await waitFor(() => expect(screen.queryByRole('region', { name: '서비스 발행' })).toBeNull());
  expect(product.publishedAt).not.toBeNull();
  expect(publishTokens).toEqual(['token-1', 'token-3']);
});
