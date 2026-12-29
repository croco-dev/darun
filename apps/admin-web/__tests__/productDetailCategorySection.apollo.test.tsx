// @vitest-environment jsdom
import { ApolloLink, Observable } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import {
  AdminProductCategorySelectionOnProductDetailCategorySectionDocument,
  ProductAlternativeManagementDocument,
  UpdateProductCategoriesOnProductDetailCategorySectionDocument,
} from '@darun/provider-graphql';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProductAlternativeManagement } from '../features/products/ProductDetailAlternativeSection/ProductAlternativeManagement';
import { ProductDetailCategorySection } from '../features/products/ProductDetailCategorySection';

afterEach(cleanup);

function alternatives(id: string, name: string) {
  return {
    tempProductBySlug: {
      __typename: 'Product' as const,
      id: 'product',
      alternativeManagement: {
        __typename: 'ProductAlternativeManagement' as const,
        automatic: [{ __typename: 'Product' as const, id, name }],
        exclusions: [],
      },
    },
  };
}

it.each([
  { scenario: 'successful refresh', readFails: false, holdInitialRead: false },
  { scenario: 'failed refresh', readFails: true, holdInitialRead: false },
  { scenario: 'late initial response', readFails: false, holdInitialRead: true },
])('refreshes automatic alternatives after category save ($scenario)', async ({ readFails, holdInitialRead }) => {
  const slug = 'fixture-product';
  const alternativesRequest = { query: ProductAlternativeManagementDocument, variables: { slug } };
  const initialAlternatives = alternatives('old', '협업 도구');
  let deliverInitialRead: (() => void) | undefined;
  const holdFirstRead = new ApolloLink((operation, forward) => {
    if (!holdInitialRead || operation.operationName !== 'ProductAlternativeManagement' || deliverInitialRead) {
      return forward(operation);
    }
    return new Observable(observer => {
      deliverInitialRead = () => {
        observer.next({ data: initialAlternatives });
        observer.complete();
      };
    });
  });
  const responses = new MockLink([
    {
      request: { query: AdminProductCategorySelectionOnProductDetailCategorySectionDocument, variables: { slug } },
      result: {
        data: {
          adminProductCategorySelection: {
            __typename: 'AdminProductCategorySelection',
            productId: 'product',
            categoryIds: ['before'],
            categories: [
              { __typename: 'Category', id: 'before', slug: 'before', labelKo: '협업' },
              { __typename: 'Category', id: 'after', slug: 'after', labelKo: '디자인' },
            ],
          },
        },
      },
    },
    ...(holdInitialRead ? [] : [{ request: alternativesRequest, result: { data: initialAlternatives } }]),
    {
      request: {
        query: UpdateProductCategoriesOnProductDetailCategorySectionDocument,
        variables: { productId: 'product', categoryIds: ['after'], expectedCategoryIds: ['before'] },
      },
      result: { data: { updateProductCategories: ['after'] } },
    },
    readFails
      ? { request: alternativesRequest, error: new Error('추천 조회 실패') }
      : { request: alternativesRequest, result: { data: alternatives('new', '디자인 도구') } },
    ...(readFails ? [{ request: alternativesRequest, result: { data: alternatives('new', '디자인 도구') } }] : []),
  ]);
  render(
    <MockedProvider link={holdFirstRead.concat(responses)}>
      <>
        <ProductDetailCategorySection slug={slug} />
        <ProductAlternativeManagement slug={slug} />
      </>
    </MockedProvider>
  );

  if (holdInitialRead) await waitFor(() => expect(deliverInitialRead).toBeDefined());
  else await screen.findByRole('button', { name: '협업 도구 자동 대안에서 제외' });
  await screen.findByRole('link', { name: '협업' });
  fireEvent.click(screen.getByRole('button', { name: '카테고리 수정' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '협업' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '디자인' }));
  fireEvent.click(screen.getByRole('button', { name: '카테고리 저장' }));

  await screen.findByText('카테고리를 저장했습니다.');
  expect(screen.getByRole('link', { name: '디자인' }).getAttribute('href')).toBe(
    'https://darun.io/ko/categories/after'
  );
  const expectedAction = readFails ? '자동 대안 다시 조회' : '디자인 도구 자동 대안에서 제외';
  await screen.findByRole('button', { name: expectedAction });
  await act(async () => deliverInitialRead?.());
  expect(screen.getByRole('button', { name: expectedAction })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '협업 도구 자동 대안에서 제외' })).toBeNull();
  if (readFails) {
    fireEvent.click(screen.getByRole('button', { name: '자동 대안 다시 조회' }));
    await screen.findByRole('button', { name: '디자인 도구 자동 대안에서 제외' });
    expect(screen.getByText('카테고리를 저장했습니다.')).toBeTruthy();
  }
});

it.each([
  { action: 'continuing the edit', recovery: 'editing' },
  { action: 'canceling and reopening the edit', recovery: 'reopen' },
  { action: 'retrying the failed read after canceling', recovery: 'read' },
])('requires a fresh selection after a conflict when $action', async ({ recovery }) => {
  const slug = 'fixture-product';
  const productId = 'product';
  const desired = ['a', 'b', 'c'];
  const selectionRequest = {
    query: AdminProductCategorySelectionOnProductDetailCategorySectionDocument,
    variables: { slug },
  };
  const selection = (categoryIds: string[]) => ({
    data: {
      adminProductCategorySelection: {
        __typename: 'AdminProductCategorySelection' as const,
        productId,
        categoryIds,
        categories: [
          { __typename: 'Category' as const, id: 'a', slug: 'a', labelKo: '협업' },
          { __typename: 'Category' as const, id: 'b', slug: 'b', labelKo: '문서' },
          { __typename: 'Category' as const, id: 'c', slug: 'c', labelKo: '디자인' },
        ],
      },
    },
  });
  const saveRequest = (expectedCategoryIds: string[], categoryIds: string[]) => ({
    query: UpdateProductCategoriesOnProductDetailCategorySectionDocument,
    variables: { productId, categoryIds, expectedCategoryIds },
  });
  const responses = new MockLink([
    { request: selectionRequest, result: selection(['a']) },
    {
      request: saveRequest(['a'], ['a', 'c']),
      result: {
        errors: [
          { message: '다른 편집에서 저장했습니다.', extensions: { code: 'product/category-selection-conflict' } },
        ],
      },
    },
    { request: selectionRequest, error: new Error('카테고리 조회 실패') },
    { request: selectionRequest, result: selection(['a', 'b']) },
    {
      request: saveRequest(['a', 'b'], desired),
      result: { data: { updateProductCategories: desired } },
    },
    {
      request: { query: ProductAlternativeManagementDocument, variables: { slug } },
      result: { data: alternatives('new', '디자인 도구') },
    },
  ]);
  render(
    <MockedProvider link={responses}>
      <ProductDetailCategorySection slug={slug} />
    </MockedProvider>
  );

  await screen.findByRole('link', { name: '협업' });
  fireEvent.click(screen.getByRole('button', { name: '카테고리 수정' }));
  const save = screen.getByRole<HTMLButtonElement>('button', { name: '카테고리 저장' });
  const design = screen.getByRole<HTMLInputElement>('checkbox', { name: '디자인' });
  fireEvent.click(design);
  fireEvent.click(save);

  await screen.findByText(/다른 편집에서 카테고리가 변경됐습니다/);
  expect(screen.getByText('마지막으로 확인한 카테고리')).toBeTruthy();
  expect(design.checked).toBe(true);
  expect(save.disabled).toBe(true);
  if (recovery === 'reopen') {
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    fireEvent.click(screen.getByRole('button', { name: '카테고리 수정' }));
    const reopenedChoice = screen.getByRole<HTMLInputElement>('checkbox', { name: '디자인' });
    expect(reopenedChoice.checked).toBe(false);
    fireEvent.click(reopenedChoice);
    expect(screen.getByText('마지막으로 확인한 카테고리')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '카테고리 저장' }).disabled).toBe(true);
  }
  const refresh = screen.getByRole('button', { name: '최신 카테고리 불러오기' });
  fireEvent.click(refresh);
  await screen.findByText(/최신 카테고리를 불러오지 못했습니다/);
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '디자인' }).checked).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '카테고리 저장' }).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: /^다시 시도$/ })).toBeNull();

  if (recovery === 'read') {
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    const retry = screen.getByRole('button', { name: /^다시 시도$/ });
    expect(document.activeElement).toBe(retry);
    fireEvent.click(retry);
    await screen.findByRole('link', { name: '문서' });
    fireEvent.click(screen.getByRole('button', { name: '카테고리 수정' }));
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '문서' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: '디자인' }));
  } else {
    fireEvent.click(screen.getByRole('button', { name: '최신 카테고리 불러오기' }));
    await screen.findByRole('link', { name: '문서' });
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '문서' }).checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '디자인' }).checked).toBe(true);
  }
  expect(screen.getByText('현재 연결된 카테고리')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '최신 카테고리 불러오기' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '카테고리 저장' }));
  await screen.findByText('카테고리를 저장했습니다.');
  expect(screen.getByRole('link', { name: '문서' })).toBeTruthy();
  expect(screen.getByRole('link', { name: '디자인' })).toBeTruthy();
});

it('충돌 뒤에는 내가 바꾼 분류만 최신 분류에 적용하고, 그사이 또 바뀌면 다시 충돌을 알린다', async () => {
  const slug = 'fixture-product';
  const productId = 'product';
  const selectionRequest = {
    query: AdminProductCategorySelectionOnProductDetailCategorySectionDocument,
    variables: { slug },
  };
  const names = { a: '협업', b: '문서', c: '디자인', d: '일정', e: '회의' };
  const selection = (categoryIds: string[]) => ({
    request: selectionRequest,
    result: {
      data: {
        adminProductCategorySelection: {
          __typename: 'AdminProductCategorySelection' as const,
          productId,
          categoryIds,
          categories: Object.entries(names).map(([id, labelKo]) => ({
            __typename: 'Category' as const,
            id,
            slug: id,
            labelKo,
          })),
        },
      },
    },
  });
  const save = (expectedCategoryIds: string[], categoryIds: string[]) => ({
    request: {
      query: UpdateProductCategoriesOnProductDetailCategorySectionDocument,
      variables: { productId, categoryIds, expectedCategoryIds },
    },
  });
  const conflict = {
    result: {
      errors: [{ message: '다른 편집에서 저장했습니다.', extensions: { code: 'product/category-selection-conflict' } }],
    },
  };
  render(
    <MockedProvider
      mocks={[
        selection(['a', 'b', 'd']),
        { ...save(['a', 'b', 'd'], ['a', 'd', 'c']), ...conflict },
        selection(['b', 'd', 'e']),
        { ...save(['b', 'd', 'e'], ['d', 'e', 'c']), ...conflict },
        selection(['b', 'e']),
        { ...save(['b', 'e'], ['e', 'c']), result: { data: { updateProductCategories: ['e', 'c'] } } },
        {
          request: { query: ProductAlternativeManagementDocument, variables: { slug } },
          result: { data: alternatives('new', '디자인 도구') },
        },
      ]}
    >
      <ProductDetailCategorySection slug={slug} />
    </MockedProvider>
  );
  const choice = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
  const submit = () => fireEvent.click(screen.getByRole('button', { name: '카테고리 저장' }));

  await screen.findByRole('link', { name: '협업' });
  fireEvent.click(screen.getByRole('button', { name: '카테고리 수정' }));
  fireEvent.click(choice('문서'));
  fireEvent.click(choice('디자인'));
  submit();
  fireEvent.click(await screen.findByRole('button', { name: '최신 카테고리 불러오기' }));
  await screen.findByRole('link', { name: '회의' });
  expect(choice('협업').checked).toBe(false);
  expect(choice('문서').checked).toBe(false);
  expect(screen.getByText('일정, 회의, 디자인')).toBeTruthy();

  submit();
  await screen.findByText(/다른 편집에서 카테고리가 변경됐습니다/);
  fireEvent.click(screen.getByRole('button', { name: '최신 카테고리 불러오기' }));
  await waitFor(() => expect(screen.queryByRole('link', { name: '일정' })).toBeNull());
  expect(screen.getByText('회의, 디자인')).toBeTruthy();
  submit();
  await screen.findByText('카테고리를 저장했습니다.');
});
