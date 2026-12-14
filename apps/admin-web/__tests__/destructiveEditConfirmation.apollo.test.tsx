// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductTranslationReview } from '../features/llm-jobs/ProductTranslationReview';
import { ScreenshotVisibleTextEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotVisibleTextEditor';

function clientReplying(reply: (operationName: string, variables: Record<string, unknown>) => ApolloLink.Result) {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          observer.next(reply(operation.operationName ?? '', operation.variables));
          observer.complete();
        })
    ),
  });
  return { client, calls };
}

const screenshotQuery = 'AdminScreenshotVisibleTextOnDetailSection';
const screenshotMutation = 'UpdateScreenshotVisibleTextOnDetailSection';
const deleteExample = { intent: 'DELETE_CONFIRMATION', excerpt: '삭제할까요?' };
const permissionExample = { intent: 'PERMISSION_RATIONALE', excerpt: '알림 권한이 필요합니다.' };

const screenshot = {
  __typename: 'AdminScreenshotVisibleText',
  id: 'shot-1',
  imageUrl: 'https://example.com/shot.png',
  imageAlt: '결제 화면',
  imageRevision: 1,
  visibleText: '공개 중인 결제 안내 문구\n삭제할까요?\n알림 권한이 필요합니다.',
  basedOnImageRevision: 1,
  textVersion: 1,
  writingExamples: [deleteExample, permissionExample],
};

function renderScreenshotEditor(client: ApolloClient) {
  render(
    <ApolloProvider client={client}>
      <ScreenshotVisibleTextEditor id="shot-1" productId="product-1" onClose={() => {}} />
    </ApolloProvider>
  );
}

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
    const inputs: unknown[] = [];
    const { client, calls } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: screenshot } };
      inputs.push(variables['input']);
      return {
        data: {
          updateScreenshotVisibleText: {
            ...screenshot,
            visibleText: null,
            basedOnImageRevision: null,
            writingExamples: [],
            textVersion: 2,
          },
        },
      };
    });
    renderScreenshotEditor(client);

    fireEvent.click(await screen.findByRole('button', { name: '저장된 문구 지우기' }));
    const dialog = screen.getByRole('dialog', { name: '저장된 문구를 지울까요?' });
    expect(dialog.textContent).toContain('공개 중인 결제 안내 문구');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain(screenshotMutation);

    fireEvent.click(screen.getByRole('button', { name: '저장된 문구 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '문구 지우기' }));
    await screen.findByText('저장된 문구를 지웠습니다.');
    expect(inputs).toEqual([
      {
        id: 'shot-1',
        productId: 'product-1',
        expectedImageRevision: 1,
        expectedTextVersion: 1,
        visibleText: null,
        writingExamples: [],
      },
    ]);
    client.stop();
  });

  it('영어 수동 교정 해제는 삭제될 교정본을 보여 주고, 확인 전에는 서버에서 지우지 않는다', async () => {
    const { client, calls } = clientReplying(name =>
      name === 'RemoveProductTranslationOverrideOnAdmin'
        ? { data: { removeAdminProductTranslationOverride: true } }
        : { data: { adminProductTranslationReview: [manualTranslation] } }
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

describe('화면 속 문구 사례 편집', () => {
  it('선택한 발췌를 추가하고 문구 정정으로 빠진 사례만 저장에서 제외한다', async () => {
    const retryExample = { intent: 'RETRY_AFTER_FAILURE', excerpt: '다시 시도해 주세요.' };
    const correctedText = '알림 권한이 필요합니다.\n저장에 실패했습니다. 다시 시도해 주세요.';
    const original = {
      ...screenshot,
      visibleText: `${screenshot.visibleText}\n저장에 실패했습니다. 다시 시도해 주세요.`,
      writingExamples: screenshot.writingExamples.map(example => ({
        __typename: 'ScreenshotWritingExample',
        ...example,
      })),
    };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: original } };
      inputs.push(variables['input']);
      return {
        data: {
          updateScreenshotVisibleText: {
            ...screenshot,
            visibleText: correctedText,
            writingExamples: [permissionExample, retryExample],
            textVersion: 2,
          },
        },
      };
    });
    renderScreenshotEditor(client);

    const text = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: '화면에서 확인한 문구' });
    const start = original.visibleText.indexOf(retryExample.excerpt);
    text.setSelectionRange(start, start + retryExample.excerpt.length);
    fireEvent.click(screen.getByRole('button', { name: '선택한 문구 가져오기' }));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '발췌 문구' }).value).toBe(retryExample.excerpt);
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.change(text, { target: { value: correctedText } });
    expect(screen.getByText(/수정한 문구에 없는 사례 1개/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs).toEqual([
      {
        id: 'shot-1',
        productId: 'product-1',
        expectedImageRevision: 1,
        expectedTextVersion: 1,
        visibleText: correctedText,
        writingExamples: [permissionExample, retryExample],
      },
    ]);
    expect(screen.queryByRole('button', { name: /삭제 전 확인 사례 제거/ })).toBeNull();
    client.stop();
  });

  it('사례를 모두 제거하면 문구를 지우지 않고 빈 목록을 저장한다', async () => {
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: screenshot } };
      inputs.push(variables['input']);
      return { data: { updateScreenshotVisibleText: { ...screenshot, writingExamples: [], textVersion: 2 } } };
    });
    renderScreenshotEditor(client);

    fireEvent.click(await screen.findByRole('button', { name: /삭제 전 확인 사례 제거/ }));
    fireEvent.click(screen.getByRole('button', { name: /권한 요청 이유 사례 제거/ }));
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs).toEqual([expect.objectContaining({ visibleText: screenshot.visibleText, writingExamples: [] })]);
    expect(screen.queryByRole('button', { name: /사례 제거/ })).toBeNull();
    client.stop();
  });

  it('정확한 발췌만 허용하며 유니코드 300자와 화면당 10개까지 추가할 수 있다', async () => {
    const atLimit = '😀'.repeat(300);
    const overLimit = `${atLimit}😀`;
    const existing = Array.from({ length: 9 }, (_, index) => ({
      intent: 'DELETE_CONFIRMATION',
      excerpt: `문구 ${index}`,
    }));
    const { client } = clientReplying(() => ({
      data: {
        adminScreenshotVisibleText: {
          ...screenshot,
          visibleText: [...existing.map(example => example.excerpt), overLimit, '다른 문구'].join('\n'),
          writingExamples: existing,
        },
      },
    }));
    renderScreenshotEditor(client);

    const excerpt = await screen.findByRole('textbox', { name: '발췌 문구' });
    const add = screen.getByRole<HTMLButtonElement>('button', { name: '사례 추가' });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'DELETE_CONFIRMATION' } });
    for (const invalid of [' ', '문구 0', '이미지에 없는 단어', overLimit]) {
      fireEvent.change(excerpt, { target: { value: invalid } });
      expect(add.disabled).toBe(true);
    }
    fireEvent.change(excerpt, { target: { value: atLimit } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(screen.getByRole('button', { name: `삭제 전 확인 사례 제거: ${atLimit}` })).toBeTruthy();
    fireEvent.change(excerpt, { target: { value: '다른 문구' } });
    expect(add.disabled).toBe(true);
    client.stop();
  });

  it('사례만 편집하다 충돌하면 최신 문구와 다른 관리자가 추가한 사례를 덮어쓰지 않는다', async () => {
    const retryExample = { intent: 'RETRY_AFTER_FAILURE', excerpt: '결제 안내' };
    const remoteExample = { intent: 'PERMISSION_RATIONALE', excerpt: '연락처 접근 안내' };
    const refreshed = {
      ...screenshot,
      visibleText: `${screenshot.visibleText}\n연락처 접근 안내`,
      writingExamples: [...screenshot.writingExamples, remoteExample],
      textVersion: 2,
    };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) {
        return { data: { adminScreenshotVisibleText: inputs.length ? refreshed : screenshot } };
      }
      inputs.push(variables['input']);
      return inputs.length === 1
        ? {
            errors: [
              {
                message: '다른 관리자가 문구를 변경했습니다.',
                extensions: { code: 'product-screenshot/text-changed' },
              },
            ],
          }
        : {
            data: {
              updateScreenshotVisibleText: {
                ...refreshed,
                writingExamples: [...refreshed.writingExamples, retryExample],
                textVersion: 3,
              },
            },
          };
    });
    renderScreenshotEditor(client);

    fireEvent.change(await screen.findByRole('textbox', { name: '발췌 문구' }), {
      target: { value: retryExample.excerpt },
    });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    fireEvent.click(await screen.findByRole('button', { name: '최신 이미지와 문구 불러오기' }));
    await screen.findByRole('button', { name: /권한 요청 이유 사례 제거: 연락처 접근 안내/ });
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs[1]).toMatchObject({
      expectedTextVersion: 2,
      visibleText: refreshed.visibleText,
      writingExamples: [...refreshed.writingExamples, retryExample],
    });
    client.stop();
  });

  it('이미지 충돌 뒤에 미저장 발췌를 보여 주되 새 이미지에 자동 저장하지 않는다', async () => {
    const refreshed = { ...screenshot, imageRevision: 2, textVersion: 2, writingExamples: [] };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) {
        return { data: { adminScreenshotVisibleText: inputs.length ? refreshed : screenshot } };
      }
      inputs.push(variables['input']);
      return inputs.length === 1
        ? {
            errors: [{ message: '이미지가 변경되었습니다.', extensions: { code: 'product-screenshot/image-changed' } }],
          }
        : { data: { updateScreenshotVisibleText: { ...refreshed, basedOnImageRevision: 2, textVersion: 3 } } };
    });
    renderScreenshotEditor(client);

    const excerpt = await screen.findByRole('textbox', { name: '발췌 문구' });
    fireEvent.change(excerpt, { target: { value: '공개 중인 결제 안내 문구' } });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.change(excerpt, { target: { value: '알림 권한이 필요합니다.' } });
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    fireEvent.click(await screen.findByRole('button', { name: '최신 이미지와 문구 불러오기' }));
    const save = await screen.findByRole('button', { name: '현재 이미지에서 확인하고 저장' });
    const previous = screen.getByText('이전 이미지에서 작성한 발췌').closest('details');
    expect(previous?.textContent).toContain('공개 중인 결제 안내 문구');
    expect(previous?.textContent).toContain('알림 권한이 필요합니다.');
    expect(screen.queryByRole('button', { name: /사례 제거/ })).toBeNull();
    fireEvent.click(save);
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs[1]).toEqual({
      id: 'shot-1',
      productId: 'product-1',
      expectedImageRevision: 2,
      expectedTextVersion: 2,
      visibleText: screenshot.visibleText,
    });
    client.stop();
  });
});
