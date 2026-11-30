// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProductVisibilityControl } from '../features/products/ProductDetailInfoSection/ProductVisibilityControl';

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
    const reason = dialog.getByRole('textbox', { name: '중지 사유 (선택)' });
    fireEvent.change(reason, { target: { value: '직전 사유' } });
    fireEvent.click(dialog.getByRole('button', { name: '공개 중지' }));
    fireEvent.click(await dialog.findByRole('button', { name: '최신 상태 확인' }));
    await waitFor(() => expect(releaseRefresh).toBeDefined());
    if (action === '닫기') fireEvent.click(dialog.getByRole('button', { name: '취소' }));
    else fireEvent.change(reason, { target: { value: '새 사유' } });
    await act(async () => releaseRefresh?.());

    if (action === '닫기') expect(screen.queryByRole('dialog', { name: '상품 공개 중지' })).toBeNull();
    else {
      expect((dialog.getByRole('textbox', { name: '중지 사유 (선택)' }) as HTMLTextAreaElement).value).toBe('새 사유');
    }
  } finally {
    cleanup();
    client.stop();
  }
});
