// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { GetProductFlowOnEditorDocument, GetProductScreenshotsOnDetailSectionDocument } from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductDetailScreenshotSection } from '../features/products/ProductDetailScreenshotSection/ProductDetailScreenshotSection';
import { answerDiscard, blocksLeaving, closeMethods, closeWindow } from './fixtures/discardPrompt';

vi.mock('@darun/utils-router', () => ({
  Link: (props: React.ComponentProps<'a'>) => (
    <a
      {...props}
      onClick={event => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        navigate(props.href);
      }}
    />
  ),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload: async () => 'https://fixture.invalid/replacement.png' }),
}));

const navigate = vi.hoisted(() => vi.fn());
const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

type ReadFailure = boolean | 'graphql';

function mountSection(ids = ['A', 'B'], deferSave = false, deferOrder = false, deferDeleteCheck = false) {
  const screenshots = ids.map(id => ({
    __typename: 'Screenshot',
    id,
    imageUrl: `https://fixture.invalid/${id}.png`,
    imageAlt: `Saved alt ${id}`,
    title: `Saved title ${id}`,
    platform: 'WEB',
    screenType: 'HOME',
    capturedOn: null as string | null,
    appVersion: null as string | null,
    screenLocale: null as string | null,
    uiElements: id === 'A' ? ['BUTTON', 'CARD'] : [],
  }));
  const queries: ((fail?: ReadFailure) => void)[] = [];
  const readSlugs: string[] = [];
  const pendingSaves: ((fail?: boolean) => void)[] = [];
  const pendingOrderSaves: (() => void)[] = [];
  const pendingDeleteChecks: (() => void)[] = [];
  const writes: Record<string, unknown>[] = [];
  const orderWrites: Record<string, unknown>[] = [];
  let coverId = ids.at(-1);
  let orderFailure: 'conflict' | 'network' | undefined;
  const cache = new InMemoryCache();
  const client = new ApolloClient({
    cache,
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'GetProductScreenshotsOnDetailSection') {
            const slug = operation.variables.slug;
            const snapshot = screenshots.map(screenshot => ({
              ...screenshot,
              captureImageUrl: screenshot.imageUrl,
            }));
            const snapshotCover = coverId;
            readSlugs.push(slug);
            queries.push(fail => {
              if (fail === 'graphql') {
                observer.next({
                  data: { tempProductBySlug: null },
                  errors: [{ message: 'Internal server error', path: ['tempProductBySlug', 'screenshots'] }],
                });
                observer.complete();
                return;
              }
              if (fail) return observer.error(new Error('Screenshot lookup unavailable'));
              observer.next({
                data: {
                  tempProductBySlug: {
                    __typename: 'Product',
                    id: slug,
                    coverScreenshot:
                      slug === 'fixture-product' && snapshotCover
                        ? { __typename: 'Screenshot', id: snapshotCover }
                        : null,
                    screenshots: slug === 'fixture-product' ? snapshot : [],
                  },
                },
              });
              observer.complete();
            });
          } else if (operation.operationName === 'AdminScreenshotComparisonReferences') {
            const completeCheck = () => {
              observer.next({ data: { adminScreenshotComparisonReferences: [] } });
              observer.complete();
            };
            if (deferDeleteCheck) pendingDeleteChecks.push(completeCheck);
            else completeCheck();
          } else if (operation.operationName === 'DeleteProductScreenshotOnDetailSection') {
            screenshots.splice(
              screenshots.findIndex(screenshot => screenshot.id === operation.variables.id),
              1
            );
            observer.next({
              data: { deleteProductScreenshot: { success: true } },
            });
            observer.complete();
          } else if (
            operation.operationName === 'UpdateProductScreenshotOnDetailSection' ||
            operation.operationName === 'UpdateProductScreenshotWithCaptureOnDetailSection'
          ) {
            const input = operation.variables.input;
            writes.push(structuredClone(input));
            const screenshot = screenshots.find(item => item.id === input.id)!;
            const previous = { ...screenshot };
            Object.assign(screenshot, input);
            const { uiElements: _uiElements, ...result } = screenshot;
            const completeSave = (fail = false) => {
              if (fail) {
                Object.assign(screenshot, previous);
                observer.next({
                  errors: [{ message: 'Capture rejected', extensions: { code: 'product/invalid-args' } }],
                });
                observer.complete();
                return;
              }
              observer.next({
                data: {
                  updateProductScreenshot: {
                    screenshot: { ...result, captureImageUrl: result.imageUrl },
                  },
                },
              });
              observer.complete();
            };
            if (deferSave) pendingSaves.push(completeSave);
            else completeSave();
          } else if (operation.operationName === 'ScreenshotImageReplacementReviewOnDetailSection') {
            const screenshot = screenshots.find(item => item.id === operation.variables.id);
            observer.next({
              data: { screenshotImageReplacementReview: { screenshot, imageRevision: 1, flowSteps: [], history: [] } },
            });
            observer.complete();
          } else if (operation.operationName === 'ReplaceProductScreenshotImageOnDetailSection') {
            const { id, imageUrl, imageAlt } = operation.variables.input;
            const screenshot = screenshots.find(item => item.id === id)!;
            Object.assign(screenshot, { imageUrl, imageAlt, capturedOn: null, appVersion: null, screenLocale: null });
            observer.next({
              data: { replaceProductScreenshotImage: { __typename: 'Screenshot', id, imageUrl, imageAlt } },
            });
            observer.complete();
          } else if (operation.operationName === 'ReorderProductScreenshotsOnDetailSection') {
            orderWrites.push(structuredClone(operation.variables));
            const completeOrder = () => {
              if (orderFailure === 'network') return observer.error(new Error('Screenshot order unavailable'));
              if (orderFailure === 'conflict') {
                observer.next({
                  errors: [{ message: 'Order changed', extensions: { code: 'product-screenshot/order-changed' } }],
                });
              } else {
                const byId = new Map(screenshots.map(row => [row.id, row]));
                const ids: string[] = operation.variables.orderedIds;
                screenshots.splice(0, screenshots.length, ...ids.map(id => byId.get(id)!));
                coverId = ids[0];
                observer.next({ data: { reorderProductScreenshots: true } });
              }
              observer.complete();
            };
            if (deferOrder) pendingOrderSaves.push(completeOrder);
            else completeOrder();
          } else if (
            operation.operationName === 'AdminScreenshotVisibleTextOnDetailSection' ||
            operation.operationName === 'UpdateScreenshotVisibleTextOnDetailSection'
          ) {
            const input = operation.variables.input;
            const visibleText = {
              __typename: 'AdminScreenshotVisibleText',
              id: input?.id ?? operation.variables.id,
              imageUrl: 'https://fixture.invalid/A.png',
              imageAlt: 'Saved alt A',
              imageRevision: 1,
              visibleText: input ? input.visibleText : '저장된 문구',
              basedOnImageRevision: 1,
              textVersion: input ? 2 : 1,
              writingExamples: input?.writingExamples ?? [],
            };
            observer.next({
              data: input ? { updateScreenshotVisibleText: visibleText } : { adminScreenshotVisibleText: visibleText },
            });
            observer.complete();
          } else observer.error(new Error(`Unexpected operation: ${operation.operationName}`));
        })
    ),
  });
  clients.push(client);
  const section = (slug = 'fixture-product') => (
    <ApolloProvider client={client}>
      <ProductDetailScreenshotSection slug={slug} />
    </ApolloProvider>
  );
  const view = render(section());
  return {
    cache,
    client,
    pendingSaves,
    pendingOrderSaves,
    pendingDeleteChecks,
    queries,
    readSlugs,
    section,
    view,
    writes,
    orderWrites,
    screenshots,
    failOrder: (failure: typeof orderFailure) => {
      orderFailure = failure;
    },
  };
}

async function finishQuery(queries: ((fail?: ReadFailure) => void)[], fail: ReadFailure = false) {
  await waitFor(() => expect(queries.length).toBeGreaterThan(0));
  await act(async () => queries.shift()!(fail));
}

function writeFlowScreenshot(client: ApolloClient, imageUrl: string) {
  const data = {
    adminProductFlow: {
      __typename: 'ProductFlow',
      id: 'fixture-flow',
      product: { __typename: 'Product', id: 'fixture-product', slug: 'fixture-product' },
      title: 'Fixture flow',
      description: '',
      platform: 'WEB' as const,
      flowType: 'ONBOARDING' as const,
      steps: [
        {
          __typename: 'ProductFlowStep',
          position: 0,
          caption: '',
          branchLabel: null,
          branchTargetScreenshotId: null,
          studyQuestion: null,
          studyExplanation: null,
          studyTargetScreenshotId: null,
          screenshot: {
            __typename: 'Screenshot',
            id: 'A',
            imageUrl,
            imageAlt: 'Saved alt A',
            title: 'Saved title A',
            platform: 'WEB' as const,
          },
        },
      ],
    },
  };
  client.writeQuery({ query: GetProductFlowOnEditorDocument, variables: { id: 'fixture-flow' }, data });
}

function card(id: string) {
  return screen.getByText(`Saved alt ${id}`, { selector: 'p[title]' }).closest('.group') as HTMLElement;
}

function visibleOrder() {
  return within(screen.getByRole('list', { name: '스크린샷 순서' }))
    .getAllByRole('img')
    .map(img => img.getAttribute('alt'));
}

it('closes the text editor without leaving it behind or closing image replacement for the same screenshot', async () => {
  const { queries } = mountSection(['A']);
  await finishQuery(queries);
  const screenshot = within(card('A'));
  const openText = screenshot.getByRole('button', { name: '화면 속 문구 수정' });
  await act(async () => fireEvent.click(openText));
  await act(async () => fireEvent.click(screenshot.getByRole('button', { name: '이미지 교체 및 기록' })));

  const text = screen.getByRole('region', { name: '화면 속 문구 수정' });
  expect(screen.getByRole('form', { name: '스크린샷 이미지 교체' })).toBeTruthy();
  await act(async () => fireEvent.click(within(text).getByRole('button', { name: '닫기' })));

  expect(screen.queryByRole('region', { name: '화면 속 문구 수정' })).toBeNull();
  expect(screen.getByRole('form', { name: '스크린샷 이미지 교체' })).toBeTruthy();
});

it('화면 속 문구와 사례를 저장한 뒤에는 묻지 않고 편집 칸을 닫는다', async () => {
  const { queries } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '화면 속 문구 수정' }));
  const editor = within(screen.getByRole('region', { name: '화면 속 문구 수정' }));
  fireEvent.change(await editor.findByLabelText('화면에서 확인한 문구'), { target: { value: '다시 시도해 주세요' } });
  fireEvent.change(editor.getByLabelText('발췌 문구'), { target: { value: '다시 시도' } });
  fireEvent.change(editor.getByLabelText('의도'), { target: { value: 'RETRY_AFTER_FAILURE' } });
  fireEvent.click(editor.getByRole('button', { name: '사례 추가' }));
  expect(blocksLeaving()).toBe(true);

  fireEvent.click(editor.getByRole('button', { name: '문구 저장' }));
  await editor.findByText('화면 속 문구를 저장했습니다.');
  expect(blocksLeaving()).toBe(false);
  fireEvent.click(editor.getByRole('button', { name: '닫기' }));
  expect(screen.queryByRole('dialog', { name: '저장하지 않고 닫을까요?' })).toBeNull();
  expect(screen.queryByRole('region', { name: '화면 속 문구 수정' })).toBeNull();
});

it('교체할 이미지나 대체 텍스트를 넣었을 때만 취소하거나 떠나기 전에 묻고, 교체한 뒤에는 묻지 않는다', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:fixture');
      static revokeObjectURL = vi.fn();
    }
  );
  const fixture = mountSection();
  await finishQuery(fixture.queries);
  const title = '스크린샷 이미지 교체';
  const open = async () => {
    fireEvent.click(within(card('A')).getByRole('button', { name: '이미지 교체 및 기록' }));
    await screen.findByLabelText('새 이미지 파일');
  };
  const cancel = () =>
    fireEvent.click(within(screen.getByRole('form', { name: title })).getByRole('button', { name: '취소' }));
  const choose = () =>
    fireEvent.change(screen.getByLabelText('새 이미지 파일'), {
      target: { files: [new File(['image'], 'replacement.png', { type: 'image/png' })] },
    });
  const alt = () => screen.getByLabelText<HTMLInputElement>('새 이미지 대체 텍스트');

  await open();
  expect(blocksLeaving()).toBe(false);
  cancel();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('form', { name: title })).toBeNull();

  await open();
  choose();
  expect(blocksLeaving()).toBe(true);
  cancel();
  answerDiscard('변경 내용 버리기');
  expect(screen.queryByRole('form', { name: title })).toBeNull();

  await open();
  fireEvent.change(alt(), { target: { value: '결제 수단을 고르는 화면' } });
  expect(blocksLeaving()).toBe(true);
  cancel();
  answerDiscard('계속 수정');
  expect(alt().value).toBe('결제 수단을 고르는 화면');

  choose();
  fireEvent.click(within(screen.getByRole('form', { name: title })).getByRole('button', { name: '이미지 교체' }));
  await waitFor(() => expect(fixture.queries).toHaveLength(1));
  expect(screen.getByRole('form', { name: title })).toBeTruthy();
  expect(blocksLeaving()).toBe(false);
  await finishQuery(fixture.queries);
  await waitFor(() => expect(screen.queryByRole('form', { name: title })).toBeNull());
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('clears the previous capture context after image replacement even when the gallery refresh fails', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:fixture';
      static revokeObjectURL = () => {};
    }
  );
  const { cache, client, queries, screenshots } = mountSection(['A']);
  Object.assign(screenshots[0], { capturedOn: '2024-02-29', appVersion: '1.2', screenLocale: 'ko' });
  // The initial query takes its snapshot during mounting, so refresh once with the populated row.
  await finishQuery(queries);
  await act(async () => {
    void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] }).catch(() => undefined);
  });
  await finishQuery(queries);
  const readCache = () => cache.extract()['Screenshot:A'];
  expect(readCache()).toMatchObject({ id: 'A', capturedOn: '2024-02-29', appVersion: '1.2', screenLocale: 'ko' });
  const open = within(card('A')).getByRole('button', { name: '이미지 교체 및 기록' });
  fireEvent.click(open);
  const form = within(screen.getByRole('form', { name: '스크린샷 이미지 교체' }));
  fireEvent.change(await form.findByLabelText('새 이미지 파일'), {
    target: { files: [new File(['img'], 'new.png', { type: 'image/png' })] },
  });
  fireEvent.change(form.getByLabelText('새 이미지 대체 텍스트'), { target: { value: 'New screenshot' } });
  fireEvent.click(form.getByRole('button', { name: '이미지 교체' }));
  await finishQuery(queries, true);

  expect(readCache()).toMatchObject({
    id: 'A',
    imageUrl: 'https://fixture.invalid/replacement.png',
    captureImageUrl: 'https://fixture.invalid/replacement.png',
    capturedOn: null,
    appVersion: null,
    screenLocale: null,
  });
});

it('이모지가 든 제목과 대체 텍스트를 100자까지 고치고, 넘으면 이유를 알리고 저장을 막는다', async () => {
  const { queries, writes } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  const longest = '🚀' + '가'.repeat(99);
  const save = screen.getByRole<HTMLButtonElement>('button', { name: /^저장$/ });
  for (const label of ['이미지 alt', '제목']) {
    const input = screen.getByLabelText<HTMLInputElement>(label);
    expect(input.maxLength).toBe(-1);
    fireEvent.change(input, { target: { value: `${longest}가` } });
    expect(screen.getByText('100자 이하로 입력해 주세요.').id).toBe(input.getAttribute('aria-describedby'));
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: longest } });
    expect(screen.queryByText('100자 이하로 입력해 주세요.')).toBeNull();
    expect(save.disabled).toBe(false);
  }
  fireEvent.click(save);
  await waitFor(() => expect(writes).toMatchObject([{ imageAlt: longest, title: longest }]));
});

it('이미지를 교체할 때도 이모지가 든 대체 텍스트를 100자까지 받고, 넘으면 이유를 알린다', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:fixture';
      static revokeObjectURL = () => {};
    }
  );
  const { queries, screenshots } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '이미지 교체 및 기록' }));
  const form = within(screen.getByRole('form', { name: '스크린샷 이미지 교체' }));
  fireEvent.change(await form.findByLabelText('새 이미지 파일'), {
    target: { files: [new File(['img'], 'new.png', { type: 'image/png' })] },
  });
  const longest = '🚀' + '가'.repeat(99);
  const alt = form.getByLabelText<HTMLInputElement>('새 이미지 대체 텍스트');
  const replace = form.getByRole<HTMLButtonElement>('button', { name: '이미지 교체' });
  expect(alt.maxLength).toBe(-1);
  fireEvent.change(alt, { target: { value: `${longest}가` } });
  expect(form.getByText('100자 이하로 입력해 주세요.').id).toBe(alt.getAttribute('aria-describedby'));
  expect(replace.disabled).toBe(true);

  fireEvent.change(alt, { target: { value: longest } });
  fireEvent.click(replace);
  await waitFor(() => expect(screenshots[0].imageAlt).toBe(longest));
});

it.each([false, true])(
  'keeps replacement capture values after an earlier save returns (late flow=%s)',
  async lateFlow => {
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = () => 'blob:fixture';
        static revokeObjectURL = () => {};
      }
    );
    const { cache, client, pendingSaves, queries } = mountSection(['A'], true);
    await finishQuery(queries);
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
    await waitFor(() => expect(pendingSaves).toHaveLength(1));
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정 닫기' }));
    fireEvent.click(within(card('A')).getByRole('button', { name: '이미지 교체 및 기록' }));
    const form = within(screen.getByRole('form', { name: '스크린샷 이미지 교체' }));
    fireEvent.change(await form.findByLabelText('새 이미지 파일'), {
      target: { files: [new File(['img'], 'new.png', { type: 'image/png' })] },
    });
    fireEvent.change(form.getByLabelText('새 이미지 대체 텍스트'), { target: { value: 'New screenshot' } });
    fireEvent.click(form.getByRole('button', { name: '이미지 교체' }));
    await finishQuery(queries, true);
    if (lateFlow) await act(async () => writeFlowScreenshot(client, 'https://fixture.invalid/A.png'));
    await act(async () => pendingSaves.shift()!());
    await finishQuery(queries, true);

    expect(cache.extract()['Screenshot:A']).toMatchObject({
      imageUrl: lateFlow ? 'https://fixture.invalid/A.png' : 'https://fixture.invalid/replacement.png',
      captureImageUrl: 'https://fixture.invalid/replacement.png',
      capturedOn: null,
      appVersion: null,
      screenLocale: null,
    });
  }
);

it.each([false, true])('keeps the last successful save during overlapping edits (second save fails=%s)', async fail => {
  const { cache, pendingSaves, queries, writes } = mountSection(['A'], true);
  await finishQuery(queries);
  const submitVersion = (version: string) => {
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: version } });
    fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  };
  submitVersion('1.0');
  await waitFor(() => expect(pendingSaves).toHaveLength(1));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정 닫기' }));
  submitVersion('2.0');
  expect(screen.getByRole('button', { name: /^저장 중/ })).toHaveProperty('disabled', true);
  expect(writes).toHaveLength(1);
  await act(async () => pendingSaves.shift()!());
  await finishQuery(queries, true);
  expect(cache.extract()['Screenshot:A']).toMatchObject({ appVersion: '1.0' });
  await waitFor(() => expect(pendingSaves).toHaveLength(1));
  expect(writes).toHaveLength(2);
  await act(async () => pendingSaves.shift()!(fail));
  if (fail) {
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Capture rejected' }))
    );
    expect(screen.getByLabelText<HTMLInputElement>('앱 버전 선택').value).toBe('2.0');
  } else {
    await finishQuery(queries, true);
  }
  expect(cache.extract()['Screenshot:A']).toMatchObject({ appVersion: fail ? '1.0' : '2.0' });
});

it('dispatches an ordinary edit after earlier capture edits for the same screenshot', async () => {
  const { cache, pendingSaves, queries, writes } = mountSection(['A'], true);
  await finishQuery(queries);
  const open = () => fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  const close = () => fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정 닫기' }));
  const submit = () => fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  open();
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '1.0' } });
  submit();
  await waitFor(() => expect(pendingSaves).toHaveLength(1));
  close();
  open();
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '2.0' } });
  submit();
  close();
  open();
  fireEvent.change(screen.getByLabelText('이미지 alt'), { target: { value: 'Corrected alt' } });
  submit();
  await act(async () => {});
  expect(writes).toHaveLength(1);

  for (const count of [1, 2, 3]) {
    await waitFor(() => expect(writes).toHaveLength(count));
    await act(async () => pendingSaves.shift()!());
    await finishQuery(queries);
  }
  expect(writes[1]).toMatchObject({ appVersion: '2.0' });
  expect(writes[2]).toMatchObject({ imageAlt: 'Corrected alt' });
  expect(cache.extract()['Screenshot:A']).toMatchObject({ imageAlt: 'Corrected alt', appVersion: '2.0' });
});

it.each([
  { label: '제목', value: 'Corrected title', patch: { title: 'Corrected title' } },
  { label: '플랫폼', value: 'IOS', patch: { platform: 'IOS' } },
])('다른 탭에서 대체 텍스트를 고친 뒤 $label만 저장해도 그 대체 텍스트가 남는다', async ({ label, value, patch }) => {
  const { queries, screenshots, writes } = mountSection(['A']);
  await finishQuery(queries);
  screenshots[0]!.imageAlt = 'Alt from another tab';
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(writes).toHaveLength(1));
  await finishQuery(queries);
  expect(writes[0]).toEqual({ id: 'A', expectedImageUrl: 'https://fixture.invalid/A.png', ...patch });
  expect(screenshots[0]).toMatchObject({ imageAlt: 'Alt from another tab', ...patch });
  await screen.findByText('Alt from another tab', { selector: 'p[title]' });
});

it.each([false, true])('rejects older gallery metadata after replacement (refresh fails=%s)', async fail => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:fixture';
      static revokeObjectURL = () => {};
    }
  );
  const { cache, queries } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: 'Previous capture' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(queries).toHaveLength(1));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정 닫기' }));
  fireEvent.click(within(card('A')).getByRole('button', { name: '이미지 교체 및 기록' }));
  const form = within(screen.getByRole('form', { name: '스크린샷 이미지 교체' }));
  fireEvent.change(await form.findByLabelText('새 이미지 파일'), {
    target: { files: [new File(['img'], 'new.png', { type: 'image/png' })] },
  });
  fireEvent.change(form.getByLabelText('새 이미지 대체 텍스트'), { target: { value: 'Replacement alt' } });
  fireEvent.click(form.getByRole('button', { name: '이미지 교체' }));
  await waitFor(() =>
    expect(cache.extract()['Screenshot:A']).toMatchObject({
      captureImageUrl: 'https://fixture.invalid/replacement.png',
      appVersion: null,
    })
  );
  await finishQuery(queries);
  await waitFor(() => expect(queries).toHaveLength(1));
  expect(cache.extract()['Screenshot:A']).toMatchObject({ appVersion: 'Previous capture' });
  expect(within(card('A')).getByRole('button', { name: '메타데이터 수정' })).toHaveProperty('disabled', true);
  await finishQuery(queries, fail);
  if (fail) {
    expect(screen.queryByRole('button', { name: '메타데이터 수정' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await finishQuery(queries);
  }
  const updated = (await screen.findByText('Replacement alt', { selector: 'p[title]' })).closest('li')!;
  fireEvent.click(within(updated).getByRole('button', { name: '메타데이터 수정' }));
  expect(within(updated).getByRole('img').getAttribute('src')).toBe('https://fixture.invalid/replacement.png');
  expect(within(updated).getByLabelText<HTMLInputElement>('앱 버전 선택').value).toBe('');
});

it('preserves a confirmed alt edit when an older gallery read precedes a queued capture save', async () => {
  const { cache, pendingSaves, queries, screenshots, writes } = mountSection(['A', 'B'], true);
  await finishQuery(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '스크린샷 삭제' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).getByRole('button', {
      name: '스크린샷 삭제',
    })
  );
  await waitFor(() => expect(queries).toHaveLength(1));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('이미지 alt'), { target: { value: 'Corrected alt' } });
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: 'Corrected title' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(pendingSaves).toHaveLength(1));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정 닫기' }));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '2.0' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await act(async () => pendingSaves.shift()!());
  await finishQuery(queries);
  await finishQuery(queries, true);
  await waitFor(() => expect(pendingSaves).toHaveLength(1));
  expect(screenshots[0]).toMatchObject({ imageAlt: 'Corrected alt', title: 'Corrected title', appVersion: '2.0' });
  expect(writes[1]).toMatchObject({ appVersion: '2.0' });
  expect(writes[1]).not.toHaveProperty('imageAlt');
  expect(writes[1]).not.toHaveProperty('title');
  await act(async () => pendingSaves.shift()!());
  await finishQuery(queries);
  expect(cache.extract()['Screenshot:A']).toMatchObject({
    imageAlt: 'Corrected alt',
    title: 'Corrected title',
    appVersion: '2.0',
  });
});

it('keeps a confirmed capture clear when an older full gallery read precedes a failed refresh', async () => {
  const { cache, client, queries, screenshots } = mountSection();
  await finishQuery(queries);
  Object.assign(screenshots[0], { appVersion: 'Old capture' });
  await act(async () => {
    void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] });
  });
  await finishQuery(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '스크린샷 삭제' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).getByRole('button', {
      name: '스크린샷 삭제',
    })
  );
  await waitFor(() => expect(queries).toHaveLength(1));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(cache.extract()['Screenshot:A']).toMatchObject({ appVersion: null }));
  await finishQuery(queries);
  await finishQuery(queries, true);
  expect(cache.extract()['Screenshot:A']).toMatchObject({ appVersion: null });
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  expect(screen.getByLabelText<HTMLInputElement>('앱 버전 선택').value).toBe('');
});

it('previews moves and cancellation, then saves a new order and refetches the real cover', async () => {
  const { queries, orderWrites, writes } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  expect(within(card('C')).getByText('대표 화면')).toBeTruthy();
  fireEvent.click(within(card('C')).getByRole('button', { name: '첫 화면으로' }));
  expect(visibleOrder()).toEqual(['Saved alt C', 'Saved alt A', 'Saved alt B']);
  expect(within(card('C')).getByText('대표 화면 예정')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '순서 변경 취소' }));
  expect(visibleOrder()).toEqual(['Saved alt A', 'Saved alt B', 'Saved alt C']);
  expect(orderWrites).toEqual([]);

  fireEvent.click(within(card('B')).getByRole('button', { name: '위로 이동' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await finishQuery(queries);
  expect(orderWrites).toEqual([
    {
      productId: 'fixture-product',
      orderedIds: ['B', 'A', 'C'],
      expectedOrderIds: ['A', 'B', 'C'],
      expectedCoverId: 'C',
    },
  ]);
  expect(writes).toEqual([]);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  expect(await within(card('B')).findByText('대표 화면')).toBeTruthy();
});

it('바꾼 순서를 저장하지 않고 떠날 때만 묻고, 계속 수정하면 순서를 남긴다', async () => {
  const { queries } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  const leave = () => fireEvent.click(screen.getByRole('link', { name: '스크린샷 추가' }));
  const leavePrompt = () => screen.queryByRole('dialog', { name: '저장하지 않고 나갈까요?' });
  leave();
  expect(leavePrompt()).toBeNull();
  expect(navigate).toHaveBeenCalledTimes(1);

  fireEvent.click(within(card('B')).getByRole('button', { name: '위로 이동' }));
  expect(blocksLeaving()).toBe(true);
  leave();
  answerDiscard('계속 수정', '저장하지 않고 나갈까요?');
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  leave();
  fireEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));
  expect(navigate).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await finishQuery(queries);
  await waitFor(() => expect(screen.queryByRole('button', { name: '순서 저장' })).toBeNull());
  leave();
  expect(leavePrompt()).toBeNull();
  expect(navigate).toHaveBeenCalledTimes(3);
  expect(blocksLeaving()).toBe(false);
});

it('keeps the same draft on a transient failure and on a conflict until the latest list loads', async () => {
  const { queries, orderWrites, screenshots, failOrder } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '아래로 이동' }));
  const save = () => fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  failOrder('network');
  save();
  await screen.findByText(/순서를 저장하지 못했습니다/);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  failOrder('conflict');
  save();
  const reload = await screen.findByRole('button', { name: '최신 목록으로 다시 시작' });
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  expect(orderWrites).toHaveLength(2);
  expect(orderWrites[1]).toEqual(orderWrites[0]);

  screenshots.splice(1, 1);
  fireEvent.click(reload);
  await finishQuery(queries);
  expect(visibleOrder()).toEqual(['Saved alt A', 'Saved alt C']);
  expect(screen.queryByRole('button', { name: '순서 저장' })).toBeNull();
});

it('can make the first listed screenshot the cover when legacy priorities are tied', async () => {
  const { queries, orderWrites } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  expect(within(card('C')).getByText('대표 화면')).toBeTruthy();
  fireEvent.click(within(card('A')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await finishQuery(queries);
  expect(orderWrites).toEqual([
    {
      productId: 'fixture-product',
      orderedIds: ['A', 'B', 'C'],
      expectedOrderIds: ['A', 'B', 'C'],
      expectedCoverId: 'C',
    },
  ]);
  expect(await within(card('A')).findByText('대표 화면')).toBeTruthy();
});

it('refreshes the saved order after an earlier metadata read can write the old order', async () => {
  const { queries, pendingOrderSaves } = mountSection(['A', 'B', 'C'], false, true);
  await finishQuery(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await waitFor(() => expect(pendingOrderSaves).toHaveLength(1));

  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('이미지 alt'), { target: { value: 'Updated alt A' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(queries).toHaveLength(1));

  await act(async () => pendingOrderSaves[0]());
  await finishQuery(queries);
  await finishQuery(queries);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Updated alt A', 'Saved alt C']);
  expect(await within(card('B')).findByText('대표 화면')).toBeTruthy();
});

it('refreshes the saved order after reopening a gallery with a retained metadata read', async () => {
  const { queries, pendingOrderSaves, section, view } = mountSection(['A', 'B', 'C'], false, true);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('이미지 alt'), { target: { value: 'Updated alt A' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(queries).toHaveLength(1));

  view.unmount();
  render(section());
  await screen.findByText('Saved alt B', { selector: 'p[title]' });
  fireEvent.click(within(card('B')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await waitFor(() => expect(pendingOrderSaves).toHaveLength(1));
  await act(async () => pendingOrderSaves[0]());
  await finishQuery(queries);
  await finishQuery(queries);

  expect(visibleOrder()).toEqual(['Saved alt B', 'Updated alt A', 'Saved alt C']);
  expect(await within(card('B')).findByText('대표 화면')).toBeTruthy();
});

it.each(['retry', 're-entry'])('reads again through %s when only the post-save read failed', async action => {
  const { queries, orderWrites, section, view } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await finishQuery(queries, true);
  await waitFor(() =>
    expect(notifications.show).toHaveBeenCalledWith({ message: '스크린샷 순서를 저장했습니다.', color: 'teal' })
  );
  expect(screen.queryByRole('list', { name: '스크린샷 순서' })).toBeNull();

  if (action === 'retry') {
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  } else {
    view.unmount();
    render(section());
  }
  await finishQuery(queries);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  expect(within(card('B')).getByText('대표 화면')).toBeTruthy();
  expect(orderWrites).toHaveLength(1);
});

it('keeps unsaved metadata while a failed post-order lookup hides and then refreshes the list', async () => {
  const { queries } = mountSection(['A', 'B', 'C']);
  await editA(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await finishQuery(queries, true);
  await waitFor(() => expect(screen.queryByRole('list', { name: '스크린샷 순서' })).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await finishQuery(queries);
  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  expectDraft();
});

it('refreshes the reopened gallery if an earlier retained read of the saved order fails', async () => {
  const { queries, orderWrites, section, view } = mountSection(['A', 'B', 'C']);
  await finishQuery(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '첫 화면으로' }));
  fireEvent.click(screen.getByRole('button', { name: '순서 저장' }));
  await waitFor(() => expect(queries).toHaveLength(1));

  view.unmount();
  render(section());
  await screen.findByText('Saved alt B', { selector: 'p[title]' });
  expect(visibleOrder()).toEqual(['Saved alt A', 'Saved alt B', 'Saved alt C']);
  await finishQuery(queries, true);
  await finishQuery(queries);

  expect(visibleOrder()).toEqual(['Saved alt B', 'Saved alt A', 'Saved alt C']);
  expect(within(card('B')).getByText('대표 화면')).toBeTruthy();
  expect(orderWrites).toHaveLength(1);
});

it.each([{ ids: [] }, { ids: ['A'] }])('omits reorder actions for a gallery with $ids', async ({ ids }) => {
  const { queries } = mountSection(ids);
  await finishQuery(queries);
  expect(screen.queryByRole('button', { name: '첫 화면으로' })).toBeNull();
  expect(screen.queryByRole('button', { name: '순서 저장' })).toBeNull();
});

async function editA(queries: ((fail?: ReadFailure) => void)[]) {
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('제목'), {
    target: { value: 'Unsaved title A' },
  });
  fireEvent.change(screen.getByLabelText('이미지 alt'), {
    target: { value: 'Unsaved alt A' },
  });
  fireEvent.change(screen.getByLabelText('플랫폼'), {
    target: { value: 'IOS' },
  });
  fireEvent.change(screen.getByLabelText('화면 유형'), {
    target: { value: 'DETAIL' },
  });
}

it('shows saved UI elements, writes changes and explicitly clears the saved list', async () => {
  const { queries, writes } = mountSection();
  await finishQuery(queries);
  const openEditor = () => fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  const group = () => screen.getByRole('group', { name: 'UI 요소' });
  const checked = () => within(group()).queryAllByRole('checkbox', { checked: true });
  const save = () => fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));

  expect(within(card('A')).getByText('버튼, 카드')).toBeTruthy();
  openEditor();
  expect(checked().map(item => item.getAttribute('value'))).toEqual(['BUTTON', 'CARD']);
  fireEvent.click(within(group()).getByRole('checkbox', { name: '버튼' }));
  fireEvent.click(within(group()).getByRole('checkbox', { name: '검색 바' }));
  save();
  await finishQuery(queries);
  expect(writes[0]).toMatchObject({ uiElements: ['CARD', 'SEARCH_BAR'] });
  await waitFor(() => expect(screen.queryByRole('group', { name: 'UI 요소' })).toBeNull());

  openEditor();
  expect(checked().map(item => item.getAttribute('value'))).toEqual(['CARD', 'SEARCH_BAR']);
  fireEvent.click(within(group()).getByRole('button', { name: '전체 해제' }));
  save();
  await finishQuery(queries);
  expect(writes[1]).toMatchObject({ uiElements: [] });
  await waitFor(() => expect(screen.queryByRole('group', { name: 'UI 요소' })).toBeNull());

  openEditor();
  expect(checked()).toEqual([]);
});

function expectDraft() {
  expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('Unsaved title A');
  expect(screen.getByLabelText<HTMLInputElement>('이미지 alt').value).toBe('Unsaved alt A');
  expect(screen.getByLabelText<HTMLSelectElement>('플랫폼').value).toBe('IOS');
  expect(screen.getByLabelText<HTMLSelectElement>('화면 유형').value).toBe('DETAIL');
}

it.each([false, true])('preserves draft A while deletion B refreshes, including failure=%s and retry', async fail => {
  const { queries, writes } = mountSection();
  await editA(queries);
  fireEvent.click(within(card('B')).getByRole('button', { name: '스크린샷 삭제' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).getByRole('button', {
      name: '스크린샷 삭제',
    })
  );
  await waitFor(() => expect(queries).toHaveLength(1));
  expectDraft();
  expect(writes).toEqual([]);
  await finishQuery(queries, fail);
  expectDraft();
  if (fail) {
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(queries).toHaveLength(1));
    expectDraft();
    await finishQuery(queries);
  }
  expect(screen.queryByText('Saved alt B', { selector: 'p[title]' })).toBeNull();
  expectDraft();
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() =>
    expect(writes).toEqual([
      {
        id: 'A',
        title: 'Unsaved title A',
        imageAlt: 'Unsaved alt A',
        expectedImageUrl: 'https://fixture.invalid/A.png',
        platform: 'IOS',
        screenType: 'DETAIL',
      },
    ])
  );
  await finishQuery(queries);
  await screen.findByText('Unsaved alt A', { selector: 'p[title]' });
  expect(screen.queryByLabelText('제목')).toBeNull();
});

it.each(['change product', 'unmount'] as const)('ignores the old deletion check after %s', async transition => {
  const { queries, pendingDeleteChecks, section, view, screenshots } = mountSection(['A'], false, false, true);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '스크린샷 삭제' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).getByRole('button', {
      name: '스크린샷 삭제',
    })
  );
  await waitFor(() => expect(pendingDeleteChecks).toHaveLength(1));

  if (transition === 'change product') view.rerender(section('other-product'));
  else view.unmount();
  await act(async () => pendingDeleteChecks.shift()?.());

  expect(screenshots.map(row => row.id)).toEqual(['A']);
});

it('does not carry an open deletion check over to another product', async () => {
  const { queries, section, view } = mountSection(['A'], false, false, true);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '스크린샷 삭제' }));
  expect(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).toBeTruthy();

  view.rerender(section('other-product'));
  expect(screen.queryByRole('dialog', { name: '스크린샷을 삭제할까요?' })).toBeNull();

  view.rerender(section());
  expect(screen.queryByRole('dialog', { name: '스크린샷을 삭제할까요?' })).toBeNull();
});

it('closes the deleted screenshot editor and announces deletion even when refresh fails', async () => {
  const { queries, writes } = mountSection();
  await editA(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '스크린샷 삭제' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: '스크린샷을 삭제할까요?' })).getByRole('button', {
      name: '스크린샷 삭제',
    })
  );
  await waitFor(() => expect(queries).toHaveLength(1));
  expect(screen.queryByLabelText('제목')).toBeNull();
  expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ message: '스크린샷이 삭제되었습니다.' }));
  await finishQuery(queries, true);
  expect(screen.queryByLabelText('제목')).toBeNull();
  expect(within(card('A')).getByRole('button', { name: '메타데이터 수정' }).getAttribute('aria-expanded')).toBe(
    'false'
  );
  expect(writes).toEqual([]);
});

it('retries an initial lookup failure and shows the loaded screenshots', async () => {
  const { queries } = mountSection();
  await finishQuery(queries, true);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await finishQuery(queries);
  expect(card('A')).toBeTruthy();
  expect(card('B')).toBeTruthy();
});

it.each(closeMethods)(
  '고친 스크린샷 정보 창을 %s(으)로 닫으면 버릴지 묻고 계속 수정하면 입력을 남긴다',
  async method => {
    const title = '스크린샷 메타데이터 수정';
    const { queries } = mountSection();
    await editA(queries);
    closeWindow(title, method);
    answerDiscard('계속 수정');
    expectDraft();
    closeWindow(title, method);
    answerDiscard('변경 내용 버리기');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '버튼' }));
    closeWindow(title, method);
    answerDiscard('계속 수정');
    fireEvent.click(screen.getByRole('checkbox', { name: '버튼' }));
    closeWindow(title, method);
    expect(screen.queryByRole('dialog')).toBeNull();
  }
);

it('closes a saved screenshot edit and retries only the list after a GraphQL read failure', async () => {
  const { queries, writes } = mountSection();
  await editA(queries);
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await finishQuery(queries, 'graphql');

  expect(notifications.show).toHaveBeenCalledExactlyOnceWith({
    message: '메타데이터가 저장되었습니다.',
    color: 'teal',
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  await finishQuery(queries);
  await screen.findByText('Unsaved alt A', { selector: 'p[title]' });
  expect(writes).toHaveLength(1);
});

it.each([false, true])(
  'updates cached capture metadata when the gallery lookup fails (legacy cache=%s)',
  async legacy => {
    const { cache, client, queries, writes } = mountSection(['A']);
    await finishQuery(queries);
    if (legacy) {
      await act(async () => {
        cache.modify({ id: 'Screenshot:A', fields: { captureImageUrl: () => null } });
      });
    }
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    fireEvent.change(screen.getByLabelText('캡처 날짜 선택'), { target: { value: '2024-02-29' } });
    fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '2.0 beta' } });
    fireEvent.change(screen.getByLabelText('화면 언어 선택'), { target: { value: 'fr-CA' } });
    fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
    await finishQuery(queries, 'graphql');

    const capture = { capturedOn: '2024-02-29', appVersion: '2.0 beta', screenLocale: 'fr-CA' };
    expect(writes).toEqual([expect.objectContaining({ id: 'A', ...capture })]);
    const cached = client.readQuery({
      query: GetProductScreenshotsOnDetailSectionDocument,
      variables: { slug: 'fixture-product' },
    });
    expect(cached?.tempProductBySlug?.screenshots).toEqual([
      expect.objectContaining({ captureImageUrl: 'https://fixture.invalid/A.png', ...capture }),
    ]);
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: '메타데이터가 저장되었습니다.' })
    );
  }
);

it('캡처 날짜는 한국 기준 오늘까지만 받고, 이미 저장된 미래 날짜는 다른 칸 저장을 막지 않는다', async () => {
  const { client, queries, screenshots, writes } = mountSection(['A']);
  await finishQuery(queries);
  screenshots[0]!.capturedOn = '2062-12-27';
  await act(async () => {
    void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] }).catch(() => undefined);
  });
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  const date = screen.getByLabelText<HTMLInputElement>('캡처 날짜 선택');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format();

  fireEvent.change(date, { target: { value: '2061-12-27' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  expect(date.validity.rangeOverflow).toBe(true);
  expect(writes).toEqual([]);
  fireEvent.change(date, { target: { value: today } });
  expect(date.validity.valid).toBe(true);

  fireEvent.change(date, { target: { value: '2062-12-27' } });
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: '2.0' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await finishQuery(queries);
  expect(writes).toEqual([expect.objectContaining({ appVersion: '2.0' })]);
  expect(writes[0]).not.toHaveProperty('capturedOn');
});

it('화면 언어를 이름으로 고쳐 저장하고, 나라 코드를 적으면 저장 전에 알린다', async () => {
  const { queries, writes } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  const code = screen.getByLabelText<HTMLInputElement>('화면 언어 선택');
  fireEvent.change(code, { target: { value: 'kr' } });
  expect(screen.getByText(/한국어 필터에 나오지 않습니다/)).toBeTruthy();
  expect(code.value).toBe('kr');
  expect(screen.getByRole('button', { name: /^저장$/ })).toHaveProperty('disabled', false);

  fireEvent.change(screen.getByRole('combobox', { name: '화면 언어 이름' }), { target: { value: 'ko' } });
  expect(screen.queryByText(/한국어 필터에 나오지 않습니다/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await finishQuery(queries);
  expect(writes).toEqual([expect.objectContaining({ id: 'A', screenLocale: 'ko' })]);
});

it.each(['new image', 'previous image'])(
  'refreshes capture values after a flow query writes the %s URL',
  async timing => {
    const { client, queries, screenshots } = mountSection(['A']);
    await finishQuery(queries);
    const original = screenshots[0]!;
    const imageUrl = 'https://fixture.invalid/replacement.png';
    const capture = { capturedOn: '2024-02-29', appVersion: '1.2', screenLocale: 'ko' };
    const currentCapture = { capturedOn: '2025-01-01', appVersion: '2.0', screenLocale: 'fr-CA' };
    const latest = { ...original, imageUrl, ...currentCapture };
    Object.assign(original, timing === 'new image' ? capture : latest);
    await act(async () => {
      void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] });
    });
    await finishQuery(queries);

    const flowImageUrl = timing === 'new image' ? imageUrl : 'https://fixture.invalid/A.png';
    await act(async () => writeFlowScreenshot(client, flowImageUrl));

    Object.assign(original, latest);
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    expect(screen.queryByLabelText('앱 버전 선택')).toBeNull();
    await finishQuery(queries);
    expect((await screen.findByLabelText<HTMLInputElement>('앱 버전 선택')).value).toBe(currentCapture.appVersion);
    expect(screen.getByLabelText<HTMLInputElement>('캡처 날짜 선택').value).toBe(currentCapture.capturedOn);
    expect(screen.getByLabelText<HTMLInputElement>('화면 언어 선택').value).toBe(currentCapture.screenLocale);
  }
);

it('keeps a later editor and its draft when another screenshot finishes refreshing', async () => {
  const { client, queries } = mountSection();
  await finishQuery(queries);
  await act(async () => writeFlowScreenshot(client, 'https://fixture.invalid/different.png'));
  await waitFor(() => expect(within(card('A')).getByRole('img').getAttribute('src')).toContain('/different.png'));
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  await waitFor(() => expect(queries).toHaveLength(1));
  fireEvent.click(within(card('B')).getByRole('button', { name: '메타데이터 수정' }));
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: 'Draft B' } });
  await finishQuery(queries);

  expect(within(card('B')).getByLabelText<HTMLInputElement>('앱 버전 선택').value).toBe('Draft B');
  expect(within(card('A')).queryByLabelText('앱 버전 선택')).toBeNull();
});

it('keeps the displayed image and submission target aligned during a capture edit', async () => {
  const { cache, client, queries, writes } = mountSection(['A']);
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  await act(async () => writeFlowScreenshot(client, 'https://fixture.invalid/previous.png'));

  expect(within(card('A')).getByRole('img', { name: 'Saved alt A' }).getAttribute('src')).toBe(
    'https://fixture.invalid/A.png'
  );
  fireEvent.change(screen.getByLabelText('앱 버전 선택'), { target: { value: 'Matching image' } });
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await finishQuery(queries, true);
  expect(writes).toEqual([expect.objectContaining({ id: 'A', expectedImageUrl: 'https://fixture.invalid/A.png' })]);
  expect(cache.extract()['Screenshot:A']).toMatchObject({
    imageUrl: 'https://fixture.invalid/previous.png',
    captureImageUrl: 'https://fixture.invalid/A.png',
    appVersion: 'Matching image',
  });
});

it('shows only the lookup error when refreshing a cached empty screenshot list fails', async () => {
  const { client, queries } = mountSection([]);
  const emptyTitle = '등록된 스크린샷이 없습니다.';
  await finishQuery(queries);
  await screen.findByText(emptyTitle);

  await act(async () => {
    void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] }).catch(() => undefined);
  });
  await finishQuery(queries, 'graphql');
  const retry = await screen.findByRole('button', { name: '다시 시도' });
  expect(screen.queryByText(emptyTitle)).toBeNull();
  fireEvent.click(retry);
  await finishQuery(queries);
  await screen.findByText(emptyTitle);
});

it.each(['leaving the route', 'switching products'])(
  'refreshes the saved product metadata after %s',
  async navigation => {
    const { pendingSaves, queries, readSlugs, section, view, writes } = mountSection(undefined, true);
    await finishQuery(queries);
    fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '검색 바' }));
    fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
    await waitFor(() => expect(pendingSaves).toHaveLength(1));

    if (navigation === 'switching products') {
      view.rerender(section('other-product'));
      await finishQuery(queries);
    }
    await act(async () => pendingSaves[0]());
    await waitFor(() => expect(queries).toHaveLength(1));
    expect(readSlugs.at(-1)).toBe('fixture-product');
    if (navigation === 'leaving the route') view.unmount();
    await finishQuery(queries);

    if (navigation === 'leaving the route') render(section());
    else view.rerender(section());
    await screen.findByText('버튼, 카드, 검색 바');
    expect(writes).toHaveLength(1);
  }
);

it('편집을 연 뒤 새로 읽은 UI 요소에 고른 항목을 더한다', async () => {
  const { client, queries, writes, screenshots } = mountSection();
  await finishQuery(queries);
  fireEvent.click(within(card('A')).getByRole('button', { name: '메타데이터 수정' }));
  screenshots[0]!.uiElements = ['BUTTON', 'CARD', 'SEARCH_BAR'];
  await act(async () => {
    void client.refetchQueries({ include: [GetProductScreenshotsOnDetailSectionDocument] });
  });
  await finishQuery(queries);

  const group = within(screen.getByRole('group', { name: 'UI 요소' }));
  expect(group.getAllByRole('checkbox', { checked: true })).toHaveLength(3);
  fireEvent.click(group.getByRole('checkbox', { name: '버튼' }));
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));

  await waitFor(() => expect(writes[0]).toMatchObject({ uiElements: ['CARD', 'SEARCH_BAR'] }));
});
