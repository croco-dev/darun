// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductFileFormatsModal } from '../features/products/ProductDetailDescriptionSection/ProductFileFormatsModal';
import { answerDiscard, closeWindow } from './fixtures/discardPrompt';

afterEach(cleanup);

it('상품의 확인 근거를 등록하고 조회하며 실패한 입력을 보존한다', async () => {
  const calls: { name: string; variables: Record<string, unknown> }[] = [];
  let items: { extension: string; action: string; sourceUrl: string }[] = [];
  let fail = true;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push({ name: operation.operationName ?? '', variables: operation.variables });
          if (operation.operationName === 'AdminFileFormatsOnProduct') {
            observer.next({
              data: {
                adminProductFileFormats: {
                  __typename: 'AdminProductFileFormats',
                  productId: 'product-1',
                  items: items.map(item => ({ __typename: 'ProductFileFormat', ...item })),
                },
              },
            });
          } else if (operation.operationName === 'SaveFileFormatOnProduct') {
            if (fail) {
              fail = false;
              observer.error(new Error('unavailable'));
              return;
            }
            const { extension, action, sourceUrl } = operation.variables['input'] as (typeof items)[number];
            items = [{ extension, action, sourceUrl }];
            observer.next({ data: { saveAdminProductFileFormat: { __typename: 'ProductFileFormat', ...items[0] } } });
          } else if (operation.operationName === 'RemoveFileFormatOnProduct') {
            items = [];
            observer.next({ data: { removeAdminProductFileFormat: true } });
          }
          observer.complete();
        })
    ),
  });
  const close = vi.fn();
  render(
    <ApolloProvider client={client}>
      <ProductFileFormatsModal slug="product-a" onClose={close} />
    </ApolloProvider>
  );
  await screen.findByText('등록한 파일 형식이 없습니다.');
  fireEvent.change(screen.getByLabelText('파일 확장자'), { target: { value: 'pdf' } });
  fireEvent.change(screen.getByLabelText('지원 동작'), { target: { value: 'EDIT' } });
  fireEvent.change(screen.getByLabelText('공식 문서 주소'), { target: { value: 'https://example.com/help' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await screen.findByRole('alert');
  closeWindow('파일 형식 수정', 'Escape');
  answerDiscard('계속 수정');
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('pdf')).toBe(screen.getByLabelText('파일 확장자'));
  expect(screen.getByDisplayValue('https://example.com/help')).toBe(screen.getByLabelText('공식 문서 주소'));
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await screen.findByText('파일 형식을 저장했습니다.');
  expect(screen.getByRole('link', { name: 'https://example.com/help' }).getAttribute('href')).toBe(
    'https://example.com/help'
  );
  expect(calls.filter(call => call.name === 'SaveFileFormatOnProduct').at(-1)?.variables).toEqual({
    input: {
      productId: 'product-1',
      extension: 'pdf',
      action: 'EDIT',
      sourceUrl: 'https://example.com/help',
    },
  });
  fireEvent.click(screen.getByRole('button', { name: '.pdf 편집 제거' }));
  await waitFor(() => expect(screen.getByText('등록한 파일 형식이 없습니다.')).toBeTruthy());
  expect(close).not.toHaveBeenCalled();
  closeWindow('파일 형식 수정', '닫기 버튼');
  expect(close).toHaveBeenCalledOnce();
  client.stop();
});
