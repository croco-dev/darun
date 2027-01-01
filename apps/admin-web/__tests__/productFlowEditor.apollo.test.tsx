// @vitest-environment jsdom
import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { notifications } from '@mantine/notifications';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductFlowEditor } from '../features/products/ProductFlowEditor/ProductFlowEditor';
import { blocksLeaving } from './fixtures/discardPrompt';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.clearAllMocks();
});

const screenshots = ['첫 화면', '둘째 화면', '추가 화면'].map((title, index) => ({
  __typename: 'ProductScreenshot',
  id: `shot-${index + 1}`,
  imageUrl: `https://fixture.invalid/shot-${index + 1}.png`,
  imageAlt: title,
  title,
  platform: 'WEB',
}));

function renderScreenshotRecovery(mode: 'create' | 'update', withBranch = false, writesEnabled = true) {
  const reads: Array<{
    succeed: (shots: Array<Omit<(typeof screenshots)[number], 'platform'> & { platform: string | null }>) => void;
    fail: (kind: 'graphql' | 'transport') => void;
  }> = [];
  const writes: Record<string, unknown>[] = [];
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'GetProductScreenshotsOnFlowEditor') {
            reads.push({
              succeed: shots => {
                observer.next({
                  data: {
                    canCreateFlowBranches: writesEnabled,
                    canCreateFlowStudies: writesEnabled,
                    tempProductBySlug: {
                      __typename: 'Product',
                      id: 'product',
                      screenshots: shots,
                    },
                  },
                });
                observer.complete();
              },
              fail: kind => {
                if (kind === 'transport') {
                  observer.error(new Error('synthetic screenshot read failure'));
                  return;
                }
                observer.next({
                  data: { tempProductBySlug: null },
                  errors: [{ message: 'Internal server error', path: ['tempProductBySlug', 'screenshots'] }],
                });
                observer.complete();
              },
            });
          } else if (operation.operationName === 'GetProductFlowOnEditor') {
            observer.next({
              data: {
                adminProductFlow: {
                  __typename: 'ProductFlow',
                  id: 'flow',
                  product: {
                    __typename: 'Product',
                    id: 'product',
                    slug: 'fixture-product',
                  },
                  title: '기존 제목',
                  description: '기존 설명',
                  platform: 'WEB',
                  flowType: 'ONBOARDING',
                  steps: screenshots.slice(0, withBranch ? 3 : 2).map((screenshot, position) => ({
                    __typename: 'ProductFlowStep',
                    position,
                    caption: `원래 설명 ${position + 1}`,
                    branchLabel: withBranch && position === 0 ? '승인 거절' : null,
                    branchTargetScreenshotId: withBranch && position === 0 ? 'shot-3' : null,
                    screenshot,
                  })),
                },
              },
            });
            observer.complete();
          } else {
            writes.push(structuredClone(operation.variables));
            observer.next({
              data: {
                [mode === 'create' ? 'createProductFlow' : 'updateProductFlow']: {
                  flow: { __typename: 'ProductFlow', id: 'flow' },
                },
              },
            });
            observer.complete();
          }
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductFlowEditor
        slug="fixture-product"
        flowId={mode === 'update' ? 'flow' : undefined}
        onSaved={onSaved}
        onCancel={onCancel}
      />
    </ApolloProvider>
  );
  return { reads, writes, onSaved, onCancel };
}

it.each(['create', 'edit'])('분기 필드가 없는 API에서도 %s 화면은 열리고 분기 설정은 제공하지 않는다', async mode => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const { query, operationName } = JSON.parse(init.body);
    if (query.includes('canCreateFlowBranches'))
      return Response.json(
        {
          errors: [
            {
              message: 'Cannot query field "canCreateFlowBranches" on type "Query".',
              extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            },
          ],
        },
        { status: 400 }
      );
    if (operationName === 'GetProductScreenshotsOnFlowEditor')
      return Response.json({ data: { tempProductBySlug: { id: 'shop', screenshots } } });
    if (query.includes('branchLabel') || query.includes('branchTargetScreenshotId'))
      return Response.json(
        {
          errors: [
            {
              message: 'Cannot query field "branchLabel" on type "VisualFlowStep".',
              extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            },
          ],
        },
        { status: 400 }
      );
    return Response.json({
      data: {
        adminProductFlow: {
          id: 'flow',
          product: { id: 'shop', slug: 'shop' },
          title: '결제',
          description: '',
          platform: 'WEB',
          flowType: 'CHECKOUT',
          steps: screenshots.map((screenshot, position) => ({ screenshot, position, caption: '이전 단계' })),
        },
      },
    });
  });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch }),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductFlowEditor
        slug="shop"
        flowId={mode === 'edit' ? 'flow' : undefined}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />
    </ApolloProvider>
  );
  if (mode === 'edit') expect((await screen.findByLabelText<HTMLInputElement>('단계 3 설명')).value).toBe('이전 단계');
  else {
    fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '결제' } });
    await waitFor(() => expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(false));
    for (const shot of screenshots) {
      fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(shot.title) }));
    }
  }
  expect(screen.queryByLabelText('단계 1 분기 화면')).toBeNull();
  expect(screen.getByRole('button', { name: mode === 'edit' ? '저장' : '추가' }).matches(':disabled')).toBe(false);
});

it.each(['create', 'update'] as const)(
  '플로 저장이 꺼져 있으면 %s 화면을 열자마자 알리고, 내용은 읽되 입력과 저장은 막는다',
  async mode => {
    const { reads, writes, onCancel } = renderScreenshotRecovery(mode, false, false);
    const title = await screen.findByLabelText<HTMLInputElement>('제목');
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => reads[0].succeed(screenshots));

    expect(screen.getByText(/지금은 플로 저장이 꺼져 있습니다/)).toBeTruthy();
    expect(title.matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(true);
    if (mode === 'update') {
      expect(title.value).toBe('기존 제목');
      expect(screen.getByLabelText<HTMLInputElement>('단계 2 설명').value).toBe('원래 설명 2');
    }
    const save = screen.getByRole('button', { name: mode === 'create' ? '추가' : '저장' });
    expect(save.matches(':disabled')).toBe(true);
    fireEvent.click(save);
    expect(writes).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledOnce();
  }
);

it('분기를 지원하는 API에서는 새 플로에 조건과 대체 화면을 저장한다', async () => {
  const { reads, writes } = renderScreenshotRecovery('create');
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '결제' } });
  await act(async () => reads[0].succeed(screenshots));
  for (const shot of screenshots) {
    fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(shot.title) }));
  }
  fireEvent.change(screen.getByLabelText('단계 1 분기 화면'), { target: { value: 'shot-3' } });
  fireEvent.change(screen.getByLabelText('단계 1 분기 조건'), { target: { value: '거절' } });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await waitFor(() =>
    expect(writes[0]).toMatchObject({
      input: { steps: [{ branchLabel: '거절', branchTargetScreenshotId: 'shot-3' }, {}, {}] },
    })
  );
});

it('선택한 전환에 질문과 해설을 모두 입력해야 다음 화면 ID와 함께 저장한다', async () => {
  const { reads, writes } = renderScreenshotRecovery('update');
  await screen.findByLabelText('단계 1 설명');
  await act(async () => reads[0].succeed(screenshots));
  fireEvent.click(screen.getByRole('checkbox', { name: /1단계에서 2단계/ }));
  fireEvent.change(screen.getByLabelText('1단계 질문'), { target: { value: '다음은?' } });
  const save = screen.getByRole('button', { name: '저장' });
  expect(save.matches(':disabled')).toBe(true);
  fireEvent.change(screen.getByLabelText('1단계 해설'), { target: { value: '결제합니다.' } });
  fireEvent.click(save);
  await waitFor(() =>
    expect(writes[0]).toMatchObject({
      input: {
        steps: [
          {
            screenshotId: 'shot-1',
            studyQuestion: '다음은?',
            studyExplanation: '결제합니다.',
            studyTargetScreenshotId: 'shot-2',
          },
          {},
        ],
      },
    })
  );
});

it('이모지가 든 플로 문구를 안내한 글자 수까지 저장하고, 넘은 칸에는 이유를 알리고 저장을 막는다', async () => {
  const { reads, writes } = renderScreenshotRecovery('update', true);
  await screen.findByLabelText('단계 1 분기 조건');
  await act(async () => reads[0].succeed(screenshots));
  fireEvent.click(screen.getByRole('checkbox', { name: /1단계에서 2단계/ }));
  fireEvent.change(screen.getByLabelText('1단계 질문'), { target: { value: '다음은?' } });
  fireEvent.change(screen.getByLabelText('1단계 해설'), { target: { value: '결제합니다.' } });
  const save = screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
  expect(save.disabled).toBe(false);
  const withEmoji = (length: number) => '🚀' + '가'.repeat(length - 1);

  for (const [label, limit] of [
    ['제목', 100],
    ['설명 선택', 2000],
    ['단계 1 설명', 300],
    ['1단계 질문', 300],
    ['1단계 해설', 1000],
    ['단계 1 분기 조건', 100],
  ] as const) {
    const input = screen.getByLabelText<HTMLInputElement>(label);
    expect(input.maxLength, label).toBe(-1);
    fireEvent.change(input, { target: { value: withEmoji(limit + 1) } });
    const error = screen.getByText(`${limit}자 이하로 입력해 주세요.`);
    expect(input.getAttribute('aria-describedby'), label).toBe(error.id);
    expect(save.disabled, label).toBe(true);
    fireEvent.change(input, { target: { value: withEmoji(limit) } });
    expect(screen.queryByText(/자 이하로 입력해 주세요/), label).toBeNull();
    expect(save.disabled, label).toBe(false);
  }

  fireEvent.click(save);
  await waitFor(() =>
    expect(writes[0]).toMatchObject({
      input: {
        title: withEmoji(100),
        description: withEmoji(2000),
        steps: [
          {
            caption: withEmoji(300),
            studyQuestion: withEmoji(300),
            studyExplanation: withEmoji(1000),
            branchLabel: withEmoji(100),
          },
          {},
          {},
        ],
      },
    })
  );
});

it('기존 분기를 해제하면 두 필드를 명시적으로 비워 저장한다', async () => {
  const { reads, writes } = renderScreenshotRecovery('update', true);
  await screen.findByLabelText('단계 1 분기 조건');
  await act(async () => reads[0].succeed(screenshots));
  fireEvent.change(screen.getByLabelText('단계 1 분기 화면'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() =>
    expect(writes[0]).toMatchObject({
      input: { steps: [{ screenshotId: 'shot-1', branchLabel: null, branchTargetScreenshotId: null }, {}, {}] },
    })
  );
});

it('분기 대상을 이동하거나 제거하면 다시 선택하기 전에는 저장할 수 없다', async () => {
  const { reads, writes } = renderScreenshotRecovery('update');
  await screen.findByLabelText('단계 1 설명');
  await act(async () => reads[0].succeed(screenshots));
  const add = async () => {
    fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
    fireEvent.click(await screen.findByRole('button', { name: /추가 화면/ }));
  };
  await add();
  const save = screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
  fireEvent.change(screen.getByLabelText('단계 1 분기 화면'), { target: { value: 'shot-3' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('단계 1 분기 조건'), { target: { value: ' 승인 거절 ' } });
  expect(save.disabled).toBe(false);
  fireEvent.click(screen.getByLabelText('단계 3 위로 이동'));
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('단계 2 제거'));
  expect(save.disabled).toBe(true);
  await add();
  fireEvent.click(save);
  await waitFor(() =>
    expect(writes[0]).toMatchObject({
      input: {
        steps: [{ screenshotId: 'shot-1', branchLabel: '승인 거절', branchTargetScreenshotId: 'shot-3' }, {}, {}],
      },
    })
  );
});

const unclassified = (...ids: string[]) =>
  ids.map(id => ({ ...screenshots[0], id, title: `미분류 ${id}`, platform: null }));

it('플랫폼이 미분류라 빠진 스크린샷 수와 분류할 곳을 알리고, 작성 중이면 떠나기 전에 묻는다', async () => {
  const { reads } = renderScreenshotRecovery('create');
  await screen.findByText('스크린샷을 불러오는 중입니다.');
  expect(screen.queryByText(/플랫폼이 미분류인/)).toBeNull();
  await act(async () => reads[0].succeed([...screenshots, ...unclassified('shot-4', 'shot-5')]));

  expect(screen.getByText(/플랫폼이 미분류인 스크린샷 2장은 단계로 추가할 수 없습니다/)).toBeTruthy();
  const link = screen.getByRole('link', { name: '스크린샷 분류하기' });
  expect(link.getAttribute('href')).toBe('/products/fixture-product#product-edit-screenshots');
  fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
  expect(screen.queryByRole('button', { name: /미분류 shot-4/ })).toBeNull();

  const followed = vi.fn((event: MouseEvent) => event.preventDefault());
  link.addEventListener('click', followed);
  fireEvent.click(link);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(followed).toHaveBeenCalledOnce();

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '작성 중인 플로' } });
  fireEvent.click(link);
  const dialog = screen.getByRole('dialog', { name: '저장하지 않고 나갈까요?' });
  fireEvent.click(within(dialog).getByRole('button', { name: '계속 수정' }));
  expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('작성 중인 플로');
});

it('모든 스크린샷이 미분류여도 빠진 이유를 알린다', async () => {
  const { reads } = renderScreenshotRecovery('create');
  await screen.findByText('스크린샷을 불러오는 중입니다.');
  await act(async () => reads[0].succeed(unclassified('shot-4')));
  expect(screen.getByText('이 플랫폼에 등록된 스크린샷이 없습니다.')).toBeTruthy();
  expect(screen.getByText(/플랫폼이 미분류인 스크린샷 1장은/)).toBeTruthy();
});

it('이미 단계로 쓰고 있는 미분류 스크린샷은 추가할 수 없는 수에 넣지 않는다', async () => {
  const { reads } = renderScreenshotRecovery('update');
  await screen.findByLabelText('제목');
  await waitFor(() => expect(reads).toHaveLength(1));
  const [used, ...rest] = screenshots;
  await act(async () => reads[0].succeed([{ ...used, platform: null }, ...rest, ...unclassified('shot-4')]));
  expect(screen.getByText(/플랫폼이 미분류인 스크린샷 1장은/)).toBeTruthy();
});

it('미분류 스크린샷이 없으면 분류 안내를 보이지 않는다', async () => {
  const { reads } = renderScreenshotRecovery('create');
  await screen.findByText('스크린샷을 불러오는 중입니다.');
  await act(async () => reads[0].succeed(screenshots));
  await waitFor(() => expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(false));
  expect(screen.queryByText(/플랫폼이 미분류인/)).toBeNull();
  expect(screen.queryByRole('link', { name: '스크린샷 분류하기' })).toBeNull();
});

it.each(['create', 'update'] as const)('recovers the %s screenshot read without resetting the draft', async mode => {
  const { reads, writes, onSaved } = renderScreenshotRecovery(mode);
  await screen.findByLabelText('제목');
  await screen.findByText('스크린샷을 불러오는 중입니다.');
  expect(screen.queryByText('이 플랫폼에 등록된 스크린샷이 없습니다.')).toBeNull();
  fireEvent.change(screen.getByLabelText('제목'), {
    target: { value: '보존할 제목' },
  });
  fireEvent.change(screen.getByLabelText('설명 선택'), {
    target: { value: '보존할 설명' },
  });
  if (mode === 'update') {
    await screen.findByLabelText('단계 1 설명');
    expect(screen.getByRole('img', { name: '첫 화면' }).getAttribute('src')).toBe(screenshots[0].imageUrl);
    fireEvent.change(screen.getByLabelText('단계 1 설명'), {
      target: { value: '편집한 첫 안내' },
    });
    fireEvent.click(screen.getByLabelText('단계 2 위로 이동'));
  }
  await act(async () => reads[0].fail('graphql'));
  await screen.findByText('스크린샷을 불러오지 못했습니다.');
  expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(true);
  expect(screen.queryByText('이 플랫폼에 등록된 스크린샷이 없습니다.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '스크린샷 다시 불러오기' }));
  await waitFor(() => expect(reads).toHaveLength(2));
  await screen.findByText('스크린샷을 불러오는 중입니다.');
  expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('보존할 제목');
  expect(screen.getByLabelText<HTMLTextAreaElement>('설명 선택').value).toBe('보존할 설명');
  if (mode === 'update') {
    expect(screen.getByLabelText<HTMLInputElement>('단계 1 설명').value).toBe('원래 설명 2');
    expect(screen.getByLabelText<HTMLInputElement>('단계 2 설명').value).toBe('편집한 첫 안내');
    expect(screen.getByRole('img', { name: '첫 화면' })).toBeTruthy();
  }
  // A second failure must remain retryable, without an unhandled refetch rejection.
  await act(async () => reads[1].fail('transport'));
  fireEvent.click(await screen.findByRole('button', { name: '스크린샷 다시 불러오기' }));
  await waitFor(() => expect(reads).toHaveLength(3));
  await act(async () => reads[2].succeed(screenshots));
  await waitFor(() => expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(false));
  expect(screen.queryByText('스크린샷을 불러오지 못했습니다.')).toBeNull();
  for (const name of mode === 'create' ? ['첫 화면', '둘째 화면'] : ['추가 화면']) {
    fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
  }
  fireEvent.click(
    screen.getByRole('button', {
      name: mode === 'create' ? '추가' : '저장',
    })
  );
  await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith('flow'));
  expect(writes).toEqual([
    {
      input: {
        ...(mode === 'create' ? { productSlug: 'fixture-product', requestId: expect.any(String) } : { id: 'flow' }),
        title: '보존할 제목',
        description: '보존할 설명',
        platform: 'WEB',
        flowType: 'ONBOARDING',
        steps:
          mode === 'create'
            ? [
                { screenshotId: 'shot-1', caption: '' },
                { screenshotId: 'shot-2', caption: '' },
              ]
            : [
                { screenshotId: 'shot-2', caption: '원래 설명 2' },
                { screenshotId: 'shot-1', caption: '편집한 첫 안내' },
                { screenshotId: 'shot-3', caption: '' },
              ],
      },
    },
  ]);
});

it.each(['create', 'update'] as const)('distinguishes a successful empty screenshot list in %s', async mode => {
  const { reads } = renderScreenshotRecovery(mode);
  await screen.findByLabelText('제목');
  await waitFor(() => expect(reads).toHaveLength(1));
  await act(async () => reads[0].succeed([]));
  await screen.findByText('이 플랫폼에 등록된 스크린샷이 없습니다.');
  expect(screen.queryByText('스크린샷을 불러오지 못했습니다.')).toBeNull();
  expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(true);
  if (mode === 'update') expect(screen.getByRole('img', { name: '첫 화면' })).toBeTruthy();
});

async function prepareCreate(respond: (input: Record<string, unknown>, attempt: number) => Response) {
  const writes: Record<string, unknown>[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new HttpLink({
      uri: 'https://fixture.invalid/graphql',
      fetch: async (_url, init) => {
        if (typeof init?.body !== 'string') throw new Error('Expected a GraphQL JSON request body');
        const { operationName, variables } = JSON.parse(init.body) as {
          operationName: string;
          variables: { input: Record<string, unknown> };
        };
        if (operationName === 'GetProductScreenshotsOnFlowEditor') {
          return Response.json({
            data: {
              canCreateFlowBranches: true,
              tempProductBySlug: { __typename: 'Product', id: 'product', screenshots },
            },
          });
        }
        writes.push(variables.input);
        return respond(variables.input, writes.length);
      },
    }),
  });
  clients.push(client);
  const onSaved = vi.fn();
  render(
    <ApolloProvider client={client}>
      <ProductFlowEditor slug="fixture-product" onSaved={onSaved} onCancel={vi.fn()} />
    </ApolloProvider>
  );
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '저장할 제목' } });
  const addStep = screen.getByRole('button', { name: '단계 추가' });
  await waitFor(() => expect(addStep.matches(':disabled')).toBe(false));
  for (const name of ['첫 화면', '둘째 화면']) {
    fireEvent.click(addStep);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
  }
  return { writes, onSaved, save: screen.getByRole('button', { name: '추가' }) };
}

const createdFlow = (id: string) =>
  Response.json({ data: { createProductFlow: { flow: { __typename: 'ProductFlow', id } } } });

const oldSchemaRejection = () =>
  Response.json(
    {
      errors: [
        {
          message:
            'Variable "$input" got invalid value { ... }; Field "requestId" is not defined by type "CreateProductFlowInput".',
          extensions: { code: 'BAD_USER_INPUT' },
        },
      ],
    },
    { status: 400, headers: { 'content-type': 'application/graphql-response+json' } }
  );

it('opens the original flow when a committed create loses its first response', async () => {
  vi.mocked(notifications.show).mockReturnValueOnce('create-failure');
  const saved = new Map<unknown, string>();
  const { onSaved, save } = await prepareCreate((input, attempt) => {
    const key = input.requestId ?? `unkeyed-${attempt}`;
    const id = saved.get(key) ?? `flow-${saved.size + 1}`;
    saved.set(key, id);
    if (attempt === 1) throw new Error('response lost after commit');
    return createdFlow(id);
  });
  fireEvent.click(save);
  await waitFor(() => expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '저장 실패' })));
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('저장할 제목');
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onSaved).toHaveBeenCalledWith('flow-1');
  expect(notifications.hide).toHaveBeenCalledWith('create-failure');
  expect([...saved.values()]).toEqual(['flow-1']);
});

it.each(['success', 'response lost'] as const)(
  'uses the old schema once after a pre-execution rejection (%s)',
  async outcome => {
    const { onSaved, save, writes } = await prepareCreate((input, attempt) => {
      if (attempt === 1) return oldSchemaRejection();
      expect(input).not.toHaveProperty('requestId');
      if (outcome === 'response lost') throw new Error('legacy response lost after commit');
      return createdFlow('legacy-flow');
    });
    fireEvent.click(save);
    if (outcome === 'success') {
      await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith('legacy-flow'));
    } else {
      expect((await screen.findByRole('alert')).textContent).toContain('다시 등록하기 전에');
      expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('저장할 제목');
      expect(save.matches(':disabled')).toBe(true);
      fireEvent.click(save);
      expect(onSaved).not.toHaveBeenCalled();
    }
    expect(writes).toHaveLength(2);
    const { requestId, ...draft } = writes[0];
    expect(requestId).toEqual(expect.any(String));
    expect(writes[1]).toEqual(draft);
  }
);

const writesDisabledRejection = () =>
  Response.json({
    data: null,
    errors: [
      {
        message: '플로 저장이 꺼져 있습니다.',
        path: ['createProductFlow'],
        extensions: { code: 'product-flow/writes-disabled' },
      },
    ],
  });

it.each(['새', '이전'])(
  '작성하는 동안 저장이 꺼지면 %s API에서도 입력 문제가 아니라고 알리고, 다시 켜지면 남은 내용으로 저장한다',
  async api => {
    let enabled = false;
    const { onSaved, save, writes } = await prepareCreate(input => {
      if (api === '이전' && input.requestId) return oldSchemaRejection();
      return enabled ? createdFlow('flow-1') : writesDisabledRejection();
    });
    fireEvent.click(save);
    await waitFor(() => expect(notifications.show).toHaveBeenCalledOnce());
    const { message } = vi.mocked(notifications.show).mock.calls[0][0];
    expect(message).toContain('플로 저장이 꺼져 있습니다');
    expect(message).not.toContain('입력 내용을 확인');
    expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('저장할 제목');
    expect(screen.getByLabelText('단계 2 설명')).toBeTruthy();
    expect(writes).toHaveLength(api === '이전' ? 2 : 1);

    enabled = true;
    await waitFor(() => expect(save.matches(':disabled')).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith('flow-1'));
  }
);

it('does not fall back to a keyless request after an earlier write could have committed', async () => {
  const { onSaved, save, writes } = await prepareCreate((_input, attempt) => {
    if (attempt === 1) throw new Error('response lost after keyed commit');
    return oldSchemaRejection();
  });
  fireEvent.click(save);
  await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(1));
  fireEvent.click(save);
  await waitFor(() => expect(notifications.show).toHaveBeenCalledTimes(2));
  expect(writes).toEqual([writes[0], writes[0]]);
  expect(writes[0]).toHaveProperty('requestId', expect.any(String));
  expect(onSaved).not.toHaveBeenCalled();
});

it.each([
  ['create', 'success'],
  ['create', 'failure'],
  ['update', 'success'],
  ['update', 'failure'],
] as const)('locks the %s draft during a delayed %s and preserves it for retry', async (mode, outcome) => {
  const writes: Record<string, unknown>[] = [];
  const completions: Array<(succeed: boolean) => void> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'GetProductScreenshotsOnFlowEditor') {
            observer.next({
              data: {
                canCreateFlowBranches: true,
                tempProductBySlug: { __typename: 'Product', id: 'product', screenshots },
              },
            });
            observer.complete();
          } else if (operation.operationName === 'GetProductFlowOnEditor') {
            observer.next({
              data: {
                adminProductFlow: {
                  __typename: 'ProductFlow',
                  id: 'flow',
                  product: { __typename: 'Product', id: 'product', slug: 'fixture-product' },
                  title: '기존 제목',
                  description: '기존 설명',
                  platform: 'WEB',
                  flowType: 'ONBOARDING',
                  steps: screenshots.slice(0, 2).map((screenshot, position) => ({
                    __typename: 'ProductFlowStep',
                    position,
                    caption: '',
                    branchLabel: null,
                    branchTargetScreenshotId: null,
                    screenshot,
                  })),
                },
              },
            });
            observer.complete();
          } else {
            writes.push(structuredClone(operation.variables));
            completions.push(succeed => {
              if (succeed) {
                observer.next({
                  data: {
                    [mode === 'create' ? 'createProductFlow' : 'updateProductFlow']: {
                      flow: { __typename: 'ProductFlow', id: 'flow' },
                    },
                  },
                });
                observer.complete();
              } else observer.error(new Error('synthetic save failure'));
            });
          }
        })
    ),
  });
  clients.push(client);
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ApolloProvider client={client}>
      <ProductFlowEditor
        slug="fixture-product"
        flowId={mode === 'update' ? 'flow' : undefined}
        onSaved={onSaved}
        onCancel={onCancel}
      />
    </ApolloProvider>
  );
  await screen.findByLabelText('제목');
  const addStepButton = screen.getByRole('button', { name: '단계 추가' });
  if (mode === 'create') {
    await waitFor(() => expect(addStepButton.matches(':disabled')).toBe(false));
    for (const name of ['첫 화면', '둘째 화면']) {
      fireEvent.click(addStepButton);
      fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
    }
  }
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '저장할 제목' } });
  fireEvent.change(screen.getByLabelText('설명 선택'), { target: { value: '저장할 설명' } });
  fireEvent.change(screen.getByLabelText('단계 1 설명'), { target: { value: '첫 안내' } });
  fireEvent.change(screen.getByLabelText('단계 2 설명'), { target: { value: '둘째 안내' } });
  fireEvent.click(screen.getByLabelText('단계 2 위로 이동'));
  fireEvent.click(addStepButton);
  const save = screen.getByRole('button', { name: mode === 'create' ? '추가' : '저장' });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));

  // Native fieldset semantics must disable every editable control, including an already-open picker.
  for (const control of view.container.querySelectorAll('input, textarea, select, button')) {
    expect(control.matches(':disabled'), control.outerHTML).toBe(true);
  }
  expect(onSaved).not.toHaveBeenCalled();
  expect(onCancel).not.toHaveBeenCalled();
  fireEvent.click(save);
  // Synthetic events also exercise the step handlers' pending guards.
  for (const name of ['단계 1 아래로 이동', '단계 2 위로 이동', '단계 1 제거', '단계 2 제거']) {
    fireEvent.click(screen.getByLabelText(name));
  }
  fireEvent.click(screen.getByRole('button', { name: /추가 화면/ }));
  expect(screen.getByLabelText<HTMLInputElement>('단계 1 설명').value).toBe('둘째 안내');
  expect(screen.getByLabelText<HTMLInputElement>('단계 2 설명').value).toBe('첫 안내');
  expect(writes).toEqual([
    {
      input: {
        ...(mode === 'create' ? { productSlug: 'fixture-product', requestId: expect.any(String) } : { id: 'flow' }),
        title: '저장할 제목',
        description: '저장할 설명',
        platform: 'WEB',
        flowType: 'ONBOARDING',
        steps: [
          { screenshotId: 'shot-2', caption: '둘째 안내' },
          { screenshotId: 'shot-1', caption: '첫 안내' },
        ],
      },
    },
  ]);
  await act(async () => completions[0](outcome === 'success'));
  if (outcome === 'failure') {
    expect(onSaved).not.toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '저장 실패', color: 'red' }));
    expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('저장할 제목');
    expect(screen.getByLabelText<HTMLTextAreaElement>('설명 선택').value).toBe('저장할 설명');
    expect(screen.getByLabelText<HTMLInputElement>('단계 1 설명').value).toBe('둘째 안내');
    expect(screen.getByLabelText<HTMLInputElement>('단계 2 설명').value).toBe('첫 안내');
    expect(save.matches(':disabled')).toBe(false);
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '재시도 제목' } });
    fireEvent.click(save);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toEqual({ input: { ...(writes[0].input as object), title: '재시도 제목' } });
    await act(async () => completions[1](true));
  }
  expect(onSaved).toHaveBeenCalledExactlyOnceWith('flow');
});

it('고친 플로를 취소할 때만 저장하지 않고 나갈지 묻고, 계속 수정하면 입력을 남긴다', async () => {
  const fixture = renderScreenshotRecovery('update');
  await waitFor(() => expect(fixture.reads).toHaveLength(1));
  await act(async () => fixture.reads[0]!.succeed(screenshots));
  const description = await screen.findByDisplayValue<HTMLTextAreaElement>('기존 설명');
  const cancel = () => fireEvent.click(screen.getByRole('button', { name: '취소' }));
  const answer = (name: string) =>
    fireEvent.click(
      within(screen.getByRole('dialog', { name: '저장하지 않고 나갈까요?' })).getByRole('button', { name })
    );

  cancel();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fixture.onCancel).toHaveBeenCalledTimes(1);

  fireEvent.change(description, { target: { value: '새로 쓴 설명' } });
  cancel();
  answer('계속 수정');
  expect(fixture.onCancel).toHaveBeenCalledTimes(1);
  expect(description.value).toBe('새로 쓴 설명');

  cancel();
  answer('저장하지 않고 나가기');
  expect(fixture.onCancel).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(fixture.onSaved).toHaveBeenCalledWith('flow'));
  expect(blocksLeaving()).toBe(false);
  cancel();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fixture.onCancel).toHaveBeenCalledTimes(3);
});
