// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ScreenshotComparisonEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotComparisonEditor';

afterEach(cleanup);

const source = (id: string) => ({
  __typename: 'AdminScreenshotComparisonSource',
  id,
  title: id,
  imageRevision: 1,
  imageUrl: null,
  imageAlt: id,
});

it('처음 저장에 실패한 묶음은 최신 저장본을 다시 열어도 입력을 지우지 않는다', async () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'SaveScreenshotComparison') {
            observer.error(new Error('network'));
            return;
          }
          observer.next({
            data: {
              adminScreenshotComparisonEditor: {
                __typename: 'AdminScreenshotComparisonEditor',
                groups: [],
                screenshots: [source('shot-1'), source('shot-2')],
              },
            },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ScreenshotComparisonEditor productId="product" />
    </ApolloProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: '화면 비교 묶음' }));
  fireEvent.change(await screen.findByLabelText('묶음 제목'), { target: { value: '결제 화면 비교' } });
  fireEvent.change(screen.getByLabelText('비교 목적'), { target: { value: '결제 단계 차이' } });
  for (const id of ['shot-1', 'shot-2']) {
    fireEvent.change(screen.getByLabelText('추가할 스크린샷'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: '비교 화면 추가' }));
  }
  for (const index of [1, 2]) {
    fireEvent.change(screen.getByLabelText(`화면 ${index} 라벨`), { target: { value: `라벨 ${index}` } });
  }
  fireEvent.submit(screen.getByLabelText('묶음 제목').closest('form')!);
  fireEvent.click(await screen.findByRole('button', { name: '최신 저장본으로 다시 열기' }));

  await screen.findByText(/아직 저장된 묶음이 없습니다/);
  expect(screen.getByLabelText<HTMLInputElement>('묶음 제목').value).toBe('결제 화면 비교');
  expect(screen.getByLabelText<HTMLTextAreaElement>('비교 목적').value).toBe('결제 단계 차이');
  expect(screen.getAllByLabelText(/화면 \d 라벨/)).toHaveLength(2);
  client.stop();
});
