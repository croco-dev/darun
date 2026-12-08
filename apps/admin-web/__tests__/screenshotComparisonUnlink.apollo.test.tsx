// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ScreenshotComparisonEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotComparisonEditor';

const editor = {
  __typename: 'AdminScreenshotComparisonEditor',
  groups: [
    {
      __typename: 'AdminScreenshotComparisonGroup',
      id: 'group-1',
      title: '결제 화면 비교',
      purpose: '결제 단계 차이',
      revision: 1,
      items: [
        { __typename: 'AdminScreenshotComparisonItem', screenshotId: 'shot-1', imageRevision: 1, label: 'A' },
        { __typename: 'AdminScreenshotComparisonItem', screenshotId: 'shot-2', imageRevision: 1, label: 'B' },
      ],
    },
  ],
  screenshots: [],
};

afterEach(() => cleanup());

it('묶음 전체 해제는 지워질 묶음을 보여 주고, 확인 전에는 서버에서 지우지 않는다', async () => {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          observer.next({
            data:
              operation.operationName === 'RemoveScreenshotComparison'
                ? { removeScreenshotComparison: true }
                : { adminScreenshotComparisonEditor: editor },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ScreenshotComparisonEditor productId="product-1" />
    </ApolloProvider>
  );

  fireEvent.click(screen.getByRole('button', { name: '화면 비교 묶음' }));
  fireEvent.change(await screen.findByLabelText('비교 묶음 선택'), { target: { value: 'group-1' } });
  fireEvent.click(screen.getByRole('button', { name: '묶음 전체 해제' }));
  const dialog = screen.getByRole('dialog', { name: '비교 묶음을 해제할까요?' });
  expect(dialog.textContent).toContain('결제 화면 비교');
  fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
  expect(calls).not.toContain('RemoveScreenshotComparison');

  fireEvent.click(screen.getByRole('button', { name: '묶음 전체 해제' }));
  fireEvent.click(screen.getByRole('button', { name: '묶음 해제' }));
  await waitFor(() => expect(calls.filter(name => name === 'RemoveScreenshotComparison')).toHaveLength(1));
  client.stop();
});
