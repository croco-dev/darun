// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { EditProductInfo } from '@darun/products-feature';
import {
  EditProductOnProductPreviousNamesFormDocument,
  TempProductBySlugOnProductPreviousNamesFormDocument,
  TempProductBySlugOnProductPreviousNamesSectionDocument,
} from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductDetailPreviousNamesSection } from '../features/products/ProductDetailPreviousNamesSection';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('편집자가 확인한 이전 이름을 등록하고 검색 문서 갱신 대상으로 저장한다', async () => {
  const slug = 'renamed-service';
  const responses = new MockLink([
    {
      request: { query: TempProductBySlugOnProductPreviousNamesSectionDocument, variables: { slug } },
      result: {
        data: {
          tempProductBySlug: {
            __typename: 'Product',
            id: 'product-1',
            previousNames: ['옛 이름'],
          },
        },
      },
    },
    {
      request: { query: TempProductBySlugOnProductPreviousNamesFormDocument, variables: { slug } },
      result: {
        data: {
          tempProductBySlug: {
            __typename: 'Product',
            id: 'product-1',
            name: '새 이름',
            previousNames: ['옛 이름'],
          },
        },
      },
    },
    {
      request: {
        query: EditProductOnProductPreviousNamesFormDocument,
        variables: { slug, input: { previousNames: ['옛 이름', '더 옛 이름'] } },
      },
      result: {
        data: {
          editProduct: {
            __typename: 'EditProductPayload',
            product: {
              __typename: 'Product',
              id: 'product-1',
              previousNames: ['옛 이름', '더 옛 이름'],
            },
          },
        },
      },
    },
    {
      request: { query: TempProductBySlugOnProductPreviousNamesFormDocument, variables: { slug } },
      result: {
        data: {
          tempProductBySlug: {
            __typename: 'Product',
            id: 'product-1',
            name: '새 이름',
            previousNames: ['옛 이름', '더 옛 이름'],
          },
        },
      },
    },
  ]);
  render(
    <MockedProvider link={responses}>
      <ProductDetailPreviousNamesSection slug={slug} />
    </MockedProvider>
  );

  await screen.findByText('옛 이름');
  fireEvent.click(screen.getByRole('button', { name: '이전 이름 수정' }));
  await screen.findByRole('textbox', { name: '이전 이름 1' });
  fireEvent.click(screen.getByRole('button', { name: '이전 이름 추가' }));
  fireEvent.change(screen.getByRole('textbox', { name: '이전 이름 2' }), {
    target: { value: ' 더 옛 이름 ' },
  });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  await screen.findByText('더 옛 이름');
  await waitFor(() =>
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('이전 이름을 저장했어요'), color: 'teal' })
    )
  );
});

it('현재 이름을 이전 이름으로 저장하지 않는다', async () => {
  const slug = 'renamed-service';
  const responses = new MockLink([
    {
      request: { query: TempProductBySlugOnProductPreviousNamesSectionDocument, variables: { slug } },
      result: {
        data: {
          tempProductBySlug: { __typename: 'Product', id: 'product-1', previousNames: [] },
        },
      },
    },
    {
      request: { query: TempProductBySlugOnProductPreviousNamesFormDocument, variables: { slug } },
      result: {
        data: {
          tempProductBySlug: {
            __typename: 'Product',
            id: 'product-1',
            name: '새 이름',
            previousNames: [],
          },
        },
      },
    },
  ]);
  render(
    <MockedProvider link={responses}>
      <ProductDetailPreviousNamesSection slug={slug} />
    </MockedProvider>
  );

  await screen.findByText('등록된 이전 이름이 없습니다.');
  fireEvent.click(screen.getByRole('button', { name: '이전 이름 수정' }));
  await screen.findByRole('button', { name: '이전 이름 추가' });
  await waitFor(() => expect(screen.getByRole('button', { name: '이전 이름 추가' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '이전 이름 추가' }));
  await screen.findByRole('textbox', { name: '이전 이름 1' });
  fireEvent.change(screen.getByRole('textbox', { name: '이전 이름 1' }), {
    target: { value: '새 이름' },
  });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  await waitFor(() =>
    expect(notifications.show).toHaveBeenCalledWith({
      message: '현재 이름은 이전 이름으로 등록할 수 없습니다.',
      color: 'red',
    })
  );
});

it('이름을 예전 이름으로 되돌리면 목록에서 그 이름이 빠지고 다른 이전 이름을 저장할 수 있다', async () => {
  const saved = { name: '새 이름', previousNames: ['옛 이름'] };
  const inputs: Record<string, unknown>[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { input } = operation.variables;
          if (input) {
            inputs.push(input);
            Object.assign(saved, input.name ? { name: input.name, previousNames: [] } : input);
          }
          const product = {
            __typename: 'Product',
            id: 'product-1',
            slug: 'renamed',
            summary: '',
            logoUrl: '',
            ...saved,
          };
          observer.next({
            data: input
              ? { editProduct: { __typename: 'EditProductPayload', product } }
              : { tempProductBySlug: product },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ProductDetailPreviousNamesSection slug="renamed" />
      <EditProductInfo slug="renamed" />
    </ApolloProvider>
  );
  await screen.findByText('옛 이름');
  await waitFor(() => expect(screen.getByLabelText('서비스 이름')).toHaveValue('새 이름'));
  fireEvent.change(screen.getByLabelText('서비스 이름'), { target: { value: '옛 이름' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('등록된 이전 이름이 없습니다.');

  fireEvent.click(screen.getByRole('button', { name: '이전 이름 수정' }));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(await dialog.findByRole('button', { name: '이전 이름 추가' }));
  fireEvent.change(dialog.getByRole('textbox', { name: '이전 이름 1' }), { target: { value: '더 옛 이름' } });
  fireEvent.click(dialog.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(inputs).toEqual([{ name: '옛 이름' }, { previousNames: ['더 옛 이름'] }]));
  client.stop();
});
