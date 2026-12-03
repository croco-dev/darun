// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductTranslationReview } from '../features/llm-jobs/ProductTranslationReview';
import { ScreenshotVisibleTextEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotVisibleTextEditor';

function clientReplying(reply: (operationName: string, variables: Record<string, unknown>) => object) {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          observer.next({ data: reply(operation.operationName ?? '', operation.variables) });
          observer.complete();
        })
    ),
  });
  return { client, calls };
}

const screenshot = {
  __typename: 'AdminScreenshotVisibleText',
  id: 'shot-1',
  imageUrl: 'https://example.com/shot.png',
  imageAlt: '결제 화면',
  imageRevision: 1,
  visibleText: '공개 중인 결제 안내 문구',
  basedOnImageRevision: 1,
  textVersion: 1,
};

const manualTranslation = {
  __typename: 'AdminProductTranslationField',
  field: 'summary',
  source: '편집 도구',
  sourceHash: 'hash',
  sourceRevision: '1',
  machineValue: 'Editing tool',
  machineStatus: 'current',
  manualValue: 'Hand-tuned editor summary',
  manualStatus: 'current',
  revision: '1',
  publishedValue: 'Hand-tuned editor summary',
  publishedOrigin: 'manual',
  fallbackReason: null,
};

afterEach(() => cleanup());

describe('되돌릴 수 없는 관리자 편집의 확인', () => {
  it('화면 속 문구 지우기는 지워질 문구를 보여 주고, 확인 전에는 서버에 쓰지 않는다', async () => {
    const { client, calls } = clientReplying((name, variables) =>
      name === 'UpdateScreenshotVisibleTextOnDetailSection'
        ? {
            updateScreenshotVisibleText: {
              ...screenshot,
              visibleText: (variables['input'] as { visibleText: string | null }).visibleText,
              textVersion: 2,
            },
          }
        : { adminScreenshotVisibleText: screenshot }
    );
    render(
      <ApolloProvider client={client}>
        <ScreenshotVisibleTextEditor id="shot-1" productId="product-1" onClose={() => {}} />
      </ApolloProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: '저장된 문구 지우기' }));
    const dialog = screen.getByRole('dialog', { name: '저장된 문구를 지울까요?' });
    expect(dialog.textContent).toContain('공개 중인 결제 안내 문구');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain('UpdateScreenshotVisibleTextOnDetailSection');

    fireEvent.click(screen.getByRole('button', { name: '저장된 문구 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '문구 지우기' }));
    await screen.findByText('저장된 문구를 지웠습니다.');
    expect(calls.filter(name => name === 'UpdateScreenshotVisibleTextOnDetailSection')).toHaveLength(1);
    client.stop();
  });

  it('영어 수동 교정 해제는 삭제될 교정본을 보여 주고, 확인 전에는 서버에서 지우지 않는다', async () => {
    const { client, calls } = clientReplying(name =>
      name === 'RemoveProductTranslationOverrideOnAdmin'
        ? { removeAdminProductTranslationOverride: true }
        : { adminProductTranslationReview: [manualTranslation] }
    );
    render(
      <ApolloProvider client={client}>
        <ProductTranslationReview productId="product-1" />
      </ApolloProvider>
    );

    fireEvent.click(screen.getByText('영어 번역 확인 및 교정'));
    fireEvent.click(await screen.findByRole('button', { name: '요약 수동 교정 해제' }));
    const dialog = screen.getByRole('dialog', { name: '요약 수동 교정을 해제할까요?' });
    expect(dialog.textContent).toContain('Hand-tuned editor summary');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain('RemoveProductTranslationOverrideOnAdmin');

    fireEvent.click(screen.getByRole('button', { name: '요약 수동 교정 해제' }));
    fireEvent.click(screen.getByRole('button', { name: '교정 해제' }));
    await waitFor(() => expect(calls).toContain('RemoveProductTranslationOverrideOnAdmin'));
    client.stop();
  });
});
