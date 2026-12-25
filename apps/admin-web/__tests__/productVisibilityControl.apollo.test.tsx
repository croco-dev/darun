// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePublishProductButton } from '../../../libs/products/feature/src/PublishProductButton/usePublishProductButton';
import { ProductTranslationReview } from '../features/llm-jobs/ProductTranslationReview';
import { useRefreshTranslationFreshness } from '../features/llm-jobs/useRefreshTranslationFreshness';
import { ProductDetailStatus } from '../features/products/ProductDetailInfoSection/ProductDetailInfoSection';
import { ProductVisibilityControl } from '../features/products/ProductDetailInfoSection/ProductVisibilityControl';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@darun/products-feature', async () => ({
  ...(await import('../../../libs/products/feature/src/IndexProductButton/IndexProductButton')),
  useProductContentDraft: () => ({ state: { enabled: true }, refetch: vi.fn() }),
  EditProductInfo: () => null,
  ProductInfo: () => null,
  PublishProductButton: () => null,
  ProductContentReviewPanel: () => null,
  contentReviewAnchor: 'product-content-review',
}));
vi.mock('../features/llm-jobs/TranslationRecovery', async importOriginal => ({
  ...(await importOriginal<typeof import('../features/llm-jobs/TranslationRecovery')>()),
  ProductTranslationRecovery: () => null,
}));

it('발행 상태의 후속 조회가 실패해도 완료된 발행을 번역 검토에 표시한다', async () => {
  const product = { __typename: 'Product', id: 'fixture', publishedAt: null as string | null };
  const failStatusRead = vi.fn(() => new Error('Could not refresh publication status'));
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          let data: object;
          switch (operation.operationName) {
            case 'TempProductOnPublishProductButton':
              if (product.publishedAt) {
                observer.error(failStatusRead());
                return;
              }
              data = { tempProductBySlug: { ...product } };
              break;
            case 'PublishProductOnPublishProductButton':
              product.publishedAt = '2026-01-01T00:00:00.000Z';
              data = { publishProduct: { __typename: 'PublishProductPayload', product: { ...product } } };
              break;
            case 'ProductTranslationReviewOnAdmin':
              data = {
                adminProductTranslationReview: [
                  {
                    __typename: 'AdminProductTranslationField',
                    field: 'name',
                    source: '편집 도구',
                    sourceHash: 'fixture-source',
                    sourceRevision: '0',
                    machineValue: 'Editor',
                    machineStatus: 'current',
                    manualValue: null,
                    manualStatus: 'missing',
                    revision: null,
                    publishedValue: product.publishedAt ? 'Editor' : null,
                    publishedOrigin: product.publishedAt ? 'machine' : null,
                    fallbackReason: null,
                  },
                ],
              };
              break;
            default:
              observer.error(new Error(`Unexpected operation ${operation.operationName}`));
              return;
          }
          observer.next({ data });
          observer.complete();
        })
    ),
  });

  function PublicationFixture() {
    const refreshTranslation = useRefreshTranslationFreshness();
    const publish = usePublishProductButton({
      slug: 'fixture',
      onPublished: productId => refreshTranslation({ productId }),
    });
    return (
      <>
        <button
          type="button"
          disabled={publish.loading}
          onClick={() => void publish.publishProduct({ kind: 'legacy' })}
        >
          발행
        </button>
        <ProductTranslationReview productId={product.id} />
      </>
    );
  }

  try {
    render(
      <ApolloProvider client={client}>
        <PublicationFixture />
      </ApolloProvider>
    );
    fireEvent.click(await screen.findByText('영어 번역 확인 및 교정'));
    await screen.findByText('현재 공개된 영어 페이지가 없습니다.');
    const publish = screen.getByRole('button', { name: '발행' });
    await waitFor(() => expect(publish).toHaveProperty('disabled', false));
    fireEvent.click(publish);
    await waitFor(() => expect(failStatusRead).toHaveBeenCalled());
    await screen.findByText('영어 페이지 적용값 · 자동 번역');
    expect(screen.queryByText('현재 공개된 영어 페이지가 없습니다.')).toBeNull();
    expect(consoleError).not.toHaveBeenCalledWith('mutation failed:', expect.anything());
  } finally {
    cleanup();
    client.stop();
    consoleError.mockRestore();
  }
});

it.each(['local', 'remote', 'after-save'] as const)(
  '공개 중지 뒤 번역 검토와 색인 재시도를 갱신한다 (%s)',
  async origin => {
    const active = {
      __typename: 'AdminProductVisibility',
      productId: 'fixture',
      revision: '1',
      publishedAt: '2026-01-01T00:00:00.000Z',
      paused: false,
      canChange: true,
      pauseReason: null,
      searchStatus: 'completed',
    };
    let paused = false;
    let deferReview = false;
    let releaseReview: (() => void) | undefined;
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const reply = (data: object) => {
              observer.next({ data });
              observer.complete();
            };
            const hidden = { ...active, paused: true, revision: '2', searchStatus: 'failed' };
            switch (operation.operationName) {
              case 'ProductOnAdminTranslationRecovery':
                reply({ tempProductBySlug: { __typename: 'Product', id: active.productId } });
                break;
              case 'ProductTranslationReviewOnAdmin': {
                const data = {
                  adminProductTranslationReview: [
                    {
                      __typename: 'AdminProductTranslationField',
                      field: 'name',
                      source: '편집 도구',
                      sourceHash: 'fixture-source',
                      sourceRevision: '0',
                      machineValue: 'Editor',
                      machineStatus: 'current',
                      manualValue: null,
                      manualStatus: 'missing',
                      revision: null,
                      publishedValue: paused ? null : 'Editor',
                      publishedOrigin: paused ? null : 'machine',
                      fallbackReason: null,
                    },
                  ],
                };
                if (deferReview) {
                  deferReview = false;
                  releaseReview = () => {
                    if (origin === 'after-save') {
                      observer.next({ errors: [{ message: 'Superseded translation read failed' }] });
                      observer.complete();
                    } else {
                      reply(data);
                    }
                  };
                } else {
                  reply(data);
                }
                break;
              }
              case 'SaveProductTranslationOverrideOnAdmin':
                reply({ saveAdminProductTranslationOverride: true });
                break;
              case 'AdminProductVisibility':
                reply({ adminProductVisibility: paused ? hidden : active });
                break;
              case 'SetAdminProductVisibility':
                paused = true;
                if (origin === 'remote') {
                  observer.next({ errors: [{ message: 'stale', extensions: { code: 'PRODUCT_VISIBILITY_STALE' } }] });
                  observer.complete();
                } else {
                  reply({ setAdminProductVisibility: hidden });
                }
                break;
              case 'ProductContentSyncStatusOnIndexProductButton':
                reply({
                  productContentSyncStatus: {
                    productId: active.productId,
                    sourceRevision: '1',
                    searchStatus: paused ? 'failed' : 'completed',
                    translationDispatchStatus: 'not_required',
                    translationJobId: null,
                    translationJobStatus: null,
                    translationJobDispatchStatus: null,
                    translationIntent: null,
                    searchIntent: {
                      intentId: paused ? 'visibility-search' : 'original-search',
                      productId: active.productId,
                      sourceRevision: paused ? '2' : '1',
                      status: paused ? 'failed' : 'completed',
                      error: paused ? 'SEARCH_WRITE_FAILED' : null,
                    },
                  },
                });
                break;
              default:
                observer.error(new Error(`Unexpected operation ${operation.operationName}`));
            }
          })
      ),
    });
    try {
      render(
        <ApolloProvider client={client}>
          <ProductDetailStatus slug="fixture" />
        </ApolloProvider>
      );
      await screen.findByText('검색 반영됨');
      const translationDisclosure = await screen.findByText('영어 번역 확인 및 교정');
      fireEvent.click(translationDisclosure);
      await screen.findByText('영어 페이지 적용값 · 자동 번역');
      fireEvent.click(screen.getByRole('button', { name: '이름 교정하기' }));
      const draft = screen.getByRole('textbox', { name: '이름 영어 교정문' });
      fireEvent.change(draft, { target: { value: 'Draft editor name' } });
      deferReview = true;
      if (origin === 'after-save') {
        fireEvent.click(screen.getByRole('button', { name: '교정 저장' }));
        await screen.findByText('교정본을 저장했습니다.');
      } else {
        fireEvent.click(screen.getByRole('button', { name: '최신 번역 불러오기' }));
      }
      await waitFor(() => expect(releaseReview).toBeDefined());
      fireEvent.click(await screen.findByRole('button', { name: '공개 중지' }));
      const dialog = within(screen.getByRole('dialog', { name: '상품 공개 중지' }));
      fireEvent.click(dialog.getByRole('button', { name: '공개 중지' }));
      if (origin === 'remote') fireEvent.click(await dialog.findByRole('button', { name: '최신 상태 확인' }));
      await screen.findByRole('button', { name: '실패한 동기화 재시도' });
      expect(screen.getByText('검색 반영 실패')).toBeTruthy();
      expect(screen.queryByText('검색 반영됨')).toBeNull();
      await screen.findByText('현재 공개된 영어 페이지가 없습니다.');
      await act(async () => releaseReview?.());
      expect(screen.queryByText('영어 페이지 적용값 · 자동 번역')).toBeNull();
      if (origin === 'after-save') {
        expect(screen.getByText('교정본을 저장했습니다.')).toBeTruthy();
        expect(within(screen.getByRole('dialog', { name: '영어 번역 확인 및 교정' })).queryByRole('alert')).toBeNull();
      } else {
        expect(screen.getByRole('textbox', { name: '이름 영어 교정문' })).toHaveProperty('value', 'Draft editor name');
      }
    } finally {
      cleanup();
      client.stop();
    }
  }
);

it('재공개 뒤 늦게 도착한 이전 색인 상태가 공개 화면을 되돌리지 않는다', async () => {
  const paused = {
    __typename: 'AdminProductVisibility',
    productId: 'fixture',
    revision: '1',
    publishedAt: '2026-01-01T00:00:00.000Z',
    paused: true,
    canChange: true,
    pauseReason: '확인 중',
    searchStatus: 'pending',
  };
  const restored = { ...paused, revision: '2', paused: false, pauseReason: null };
  let releaseOldPoll: (() => void) | undefined;
  let reads = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'SetAdminProductVisibility') {
            expect(operation.variables.input).toMatchObject({ visible: true, expectedRevision: '1' });
            observer.next({ data: { setAdminProductVisibility: restored } });
            observer.complete();
            return;
          }
          reads += 1;
          if (reads === 1) {
            observer.next({ data: { adminProductVisibility: paused } });
            observer.complete();
          } else if (reads === 2) {
            releaseOldPoll = () => {
              observer.next({ data: { adminProductVisibility: { ...paused, searchStatus: 'completed' } } });
              observer.complete();
            };
          } else {
            observer.next({ data: { adminProductVisibility: { ...restored, searchStatus: 'completed' } } });
            observer.complete();
          }
        })
    ),
  });

  vi.useFakeTimers();
  try {
    await act(async () => {
      render(
        <ApolloProvider client={client}>
          <ProductVisibilityControl slug="fixture" />
        </ApolloProvider>
      );
    });
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(releaseOldPoll).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '다시 공개' }));
    const confirm = within(screen.getByRole('dialog', { name: '상품 다시 공개' }));
    await act(async () => fireEvent.click(confirm.getByRole('button', { name: '다시 공개' })));
    await act(async () => releaseOldPoll?.());
    expect(screen.getByText('공개 중', { exact: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: '공개 중지' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '다시 공개' })).toBeNull();
    expect(screen.getByText(/검색 색인 반영을 기다리고 있습니다/)).toBeTruthy();

    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.queryByText(/검색 색인 반영을 기다리고 있습니다/)).toBeNull();
  } finally {
    cleanup();
    client.stop();
    vi.useRealTimers();
  }
});

it.each(['닫기', '사유 편집'])('최신 상태 확인 중 %s 뒤에는 이전 입력을 복원하지 않는다', async action => {
  const before = {
    __typename: 'AdminProductVisibility',
    productId: 'fixture',
    revision: '1',
    publishedAt: '2026-01-01T00:00:00.000Z',
    paused: false,
    canChange: true,
    pauseReason: null,
    searchStatus: null,
  };
  let reads = 0;
  let releaseRefresh: (() => void) | undefined;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'SetAdminProductVisibility') {
            observer.next({ errors: [{ message: 'stale', extensions: { code: 'PRODUCT_VISIBILITY_STALE' } }] });
            observer.complete();
            return;
          }
          reads += 1;
          if (reads === 1) {
            observer.next({ data: { adminProductVisibility: before } });
            observer.complete();
          } else {
            releaseRefresh = () => {
              observer.next({ data: { adminProductVisibility: { ...before, revision: '2' } } });
              observer.complete();
            };
          }
        })
    ),
  });
  try {
    render(
      <ApolloProvider client={client}>
        <ProductVisibilityControl slug="fixture" />
      </ApolloProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '공개 중지' }));
    const dialog = within(screen.getByRole('dialog', { name: '상품 공개 중지' }));
    const reason = dialog.getByRole('textbox', { name: '중지 사유 선택' });
    fireEvent.change(reason, { target: { value: '직전 사유' } });
    fireEvent.click(dialog.getByRole('button', { name: '공개 중지' }));
    fireEvent.click(await dialog.findByRole('button', { name: '최신 상태 확인' }));
    await waitFor(() => expect(releaseRefresh).toBeDefined());
    if (action === '닫기') fireEvent.click(dialog.getByRole('button', { name: '취소' }));
    else fireEvent.change(reason, { target: { value: '새 사유' } });
    await act(async () => releaseRefresh?.());

    if (action === '닫기') expect(screen.queryByRole('dialog', { name: '상품 공개 중지' })).toBeNull();
    else {
      expect((dialog.getByRole('textbox', { name: '중지 사유 선택' }) as HTMLTextAreaElement).value).toBe('새 사유');
    }
  } finally {
    cleanup();
    client.stop();
  }
});

it('공개 상태를 읽지 못하면 이유를 알리고 다시 불러온다', async () => {
  let fails = true;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          if (fails) {
            observer.error(new Error('network'));
            return;
          }
          observer.next({
            data: {
              adminProductVisibility: {
                __typename: 'AdminProductVisibility',
                productId: 'fixture',
                revision: '1',
                publishedAt: '2026-01-01T00:00:00.000Z',
                paused: false,
                canChange: true,
                pauseReason: null,
                searchStatus: 'synced',
              },
            },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ProductVisibilityControl slug="fixture" />
    </ApolloProvider>
  );
  expect((await screen.findByRole('alert')).textContent).toContain('공개 상태를 불러오지 못했습니다');
  fails = false;
  fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
  await screen.findByText('공개 중');
  expect(screen.queryByRole('alert')).toBeNull();
  cleanup();
  client.stop();
});
