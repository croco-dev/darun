// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import {
  GetProductFlowOnEditorDocument,
  GetProductFlowsOnDetailSectionDocument,
  UpdateProductScreenshotOnDetailSectionDocument,
} from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductDetailFlowSection } from '../features/products/ProductDetailFlowSection/ProductDetailFlowSection';
import { ProductFlowEditor } from '../features/products/ProductFlowEditor/ProductFlowEditor';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const screenshots = [1, 2, 3].map(index => ({
  __typename: 'Screenshot',
  id: `shot-${index}`,
  imageUrl: `https://fixture.invalid/${index}.png`,
  imageAlt: `화면 ${index}`,
  title: `화면 ${index}`,
  platform: 'WEB',
  screenType: null,
  capturedOn: null,
  appVersion: null,
  screenLocale: null,
}));

function makeFlow(id: string, slug: string) {
  return {
    __typename: 'ProductFlow',
    id,
    product: { __typename: 'Product', id: slug, slug },
    title: `${slug} 기존 플로`,
    description: '기존 설명',
    platform: 'WEB',
    flowType: 'SIGN_UP',
    stepCount: 2,
    coverScreenshot: screenshots[0],
    steps: screenshots.slice(0, 2).map((screenshot, position) => ({
      __typename: 'ProductFlowStep',
      position,
      caption: `기존 안내 ${position + 1}`,
      branchLabel: null,
      branchTargetScreenshotId: null,
      studyQuestion: null,
      studyExplanation: null,
      studyTargetScreenshotId: null,
      screenshot,
    })),
  };
}

function setup({
  failSavedList = false,
  extraFlows = 0,
  pageFailures = [],
  writesEnabled = true,
}: {
  failSavedList?: boolean;
  extraFlows?: number;
  pageFailures?: number[];
  writesEnabled?: boolean | 'unsupported';
} = {}) {
  const flows = [
    makeFlow('flow-alpha', 'alpha'),
    ...Array.from({ length: extraFlows }, (_, index) => ({
      ...makeFlow(`flow-alpha-${String(index + 1).padStart(3, '0')}`, 'alpha'),
      title: `추가 플로 ${index + 1}`,
    })),
    makeFlow('flow-beta', 'beta'),
  ];
  const pageRequests: (string | null)[] = [];
  const requests: string[] = [];
  let saved = false;
  let failedList = false;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const name = operation.operationName ?? '';
          requests.push(name);
          let data;
          if (name === 'GetFlowWritesOnDetailSection') {
            if (writesEnabled === 'unsupported') {
              observer.next({
                errors: [
                  {
                    message: 'Cannot query field "canCreateFlowBranches" on type "Query".',
                    extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                  },
                ],
              });
              observer.complete();
              return;
            }
            data = { canCreateFlowBranches: writesEnabled };
          } else if (name === 'GetProductFlowsOnDetailSection') {
            const after: string | null = operation.variables.after ?? null;
            pageRequests.push(after);
            if (pageFailures.includes(pageRequests.length)) {
              observer.error(new Error('synthetic page failure'));
              return;
            }
            if (saved && failSavedList && !failedList) {
              failedList = true;
              observer.error(new Error('synthetic post-save list failure'));
              return;
            }
            const matching = flows.filter(
              flow => flow.product.slug === operation.variables.slug && (!after || flow.id > after)
            );
            const page = matching.slice(0, 24);
            data = {
              adminProductFlowSummaries: {
                edges: page.map(flow => ({
                  node: { ...flow, __typename: 'AdminProductFlowSummary' },
                })),
                pageInfo: {
                  hasNextPage: matching.length > 24,
                  endCursor: page.at(-1)?.id ?? null,
                },
              },
            };
          } else if (name === 'UpdateProductScreenshotOnDetailSection') {
            const { id, imageAlt } = operation.variables.input;
            const screenshot = screenshots.find(shot => shot.id === id);
            data = { updateProductScreenshot: { screenshot: { ...screenshot, imageAlt } } };
          } else if (name === 'DeleteProductFlowOnDetailSection') {
            const index = flows.findIndex(flow => flow.id === operation.variables.id);
            if (index >= 0) flows.splice(index, 1);
            data = { deleteProductFlow: { success: index >= 0 } };
          } else if (name === 'GetProductFlowOnEditor') {
            data = {
              adminProductFlow: flows.find(flow => flow.id === operation.variables.id),
            };
          } else if (name === 'GetProductScreenshotsOnFlowEditor') {
            data = {
              canCreateFlowBranches: true,
              canCreateFlowStudies: true,
              tempProductBySlug: {
                __typename: 'Product',
                id: operation.variables.slug,
                screenshots,
              },
            };
          } else {
            const input = operation.variables.input;
            const flow = input.id ? flows.find(item => item.id === input.id)! : makeFlow('flow-created', 'alpha');
            Object.assign(flow, {
              title: input.title,
              description: input.description,
              platform: input.platform,
              flowType: input.flowType,
              stepCount: input.steps.length,
              coverScreenshot: screenshots.find(shot => shot.id === input.steps[0].screenshotId),
              steps: input.steps.map((step: { screenshotId: string; caption: string }, position: number) => ({
                __typename: 'ProductFlowStep',
                position,
                caption: step.caption,
                branchLabel: null,
                branchTargetScreenshotId: null,
                studyQuestion: null,
                studyExplanation: null,
                studyTargetScreenshotId: null,
                screenshot: screenshots.find(shot => shot.id === step.screenshotId),
              })),
            });
            if (!input.id) flows.push(flow);
            saved = true;
            data = {
              [input.id ? 'updateProductFlow' : 'createProductFlow']: {
                flow: { __typename: 'ProductFlow', id: flow.id },
              },
            };
          }
          // A transport response is a snapshot, never the mutable backing fixture.
          observer.next({ data: structuredClone(data) });
          observer.complete();
        })
    ),
  });
  clients.push(client);

  function Harness() {
    const [route, setRoute] = useState('list');
    return (
      <ApolloProvider client={client}>
        <div
          onClick={event => {
            const anchor = (event.target as Element).closest('a');
            if (!anchor) return;
            event.preventDefault();
            const path = anchor.getAttribute('href')!;
            setRoute(path.endsWith('/new') ? 'new' : path.split('/').at(-2)!);
          }}
        >
          {route === 'list' ? (
            <ProductDetailFlowSection slug="alpha" />
          ) : (
            <ProductFlowEditor
              key={route}
              slug="alpha"
              flowId={route === 'new' ? undefined : route}
              onSaved={id => setRoute(route === 'new' ? id : 'list')}
              onCancel={() => setRoute('list')}
            />
          )}
        </div>
      </ApolloProvider>
    );
  }
  return { client, requests, pageRequests, Harness };
}

async function addStep(name: string) {
  fireEvent.click(screen.getByRole('button', { name: '단계 추가' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(name) }));
}

function blocksLeaving() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it('플로 저장이 꺼져 있으면 상품 상세의 플로 목록에도 알린다', async () => {
  const { Harness } = setup({ writesEnabled: false });
  render(<Harness />);
  await screen.findByText('alpha 기존 플로');
  expect(await screen.findByText(/지금은 플로 저장이 꺼져 있습니다/)).toBeTruthy();
});

it('저장 가능 여부를 알려 주지 않는 API에서는 안내 없이 플로 목록을 그대로 보여 준다', async () => {
  const { Harness, requests } = setup({ writesEnabled: 'unsupported' });
  render(<Harness />);
  await screen.findByText('alpha 기존 플로');
  await waitFor(() => expect(requests).toContain('GetFlowWritesOnDetailSection'));
  expect(screen.queryByText(/플로 저장이 꺼져 있습니다/)).toBeNull();
  expect(screen.getByRole('link', { name: '플로 추가' })).toBeTruthy();
});

it('opens the saved flow, then refreshes the previously unmounted list once', async () => {
  const { Harness, requests } = setup();
  render(<Harness />);
  await screen.findByText('alpha 기존 플로');
  fireEvent.click(screen.getByRole('link', { name: '플로 추가' }));
  await screen.findByLabelText('제목');
  await waitFor(() => expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(false));
  fireEvent.change(screen.getByLabelText('제목'), {
    target: { value: '새 가입 흐름' },
  });
  await addStep('화면 2');
  await addStep('화면 3');
  fireEvent.change(screen.getByLabelText('단계 1 설명'), {
    target: { value: '저장한 첫 안내' },
  });
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await screen.findByRole('button', { name: '저장' });
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('새 가입 흐름'));
  expect(screen.getByLabelText<HTMLInputElement>('단계 1 설명').value).toBe('저장한 첫 안내');
  expect(requests.filter(name => name === 'GetProductFlowOnEditor')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await screen.findByText('새 가입 흐름');
  expect(screen.getAllByText('새 가입 흐름')).toHaveLength(1);
  expect(requests.filter(name => name === 'GetProductFlowsOnDetailSection')).toHaveLength(2);
  expect(requests.filter(name => name === 'CreateProductFlowOnEditor')).toHaveLength(1);
});

it('refreshes edited title, steps, cover and captions while keeping another product cache intact', async () => {
  const { Harness, client, requests } = setup();
  await client.query({
    query: GetProductFlowsOnDetailSectionDocument,
    variables: { slug: 'beta' },
  });
  await client.query({
    query: GetProductFlowOnEditorDocument,
    variables: { id: 'flow-beta' },
  });
  const betaList = client.readQuery({
    query: GetProductFlowsOnDetailSectionDocument,
    variables: { slug: 'beta' },
  });
  const betaFlow = client.readQuery({
    query: GetProductFlowOnEditorDocument,
    variables: { id: 'flow-beta' },
  });
  render(<Harness />);
  await screen.findByText('alpha 기존 플로');
  fireEvent.click(screen.getByRole('link', { name: 'alpha 기존 플로 플로 수정' }));
  await screen.findByLabelText('제목');
  expect(blocksLeaving()).toBe(false);
  fireEvent.change(screen.getByLabelText('제목'), {
    target: { value: '저장된 새 제목' },
  });
  expect(blocksLeaving()).toBe(true);
  fireEvent.click(screen.getByLabelText('단계 2 위로 이동'));
  await addStep('화면 3');
  fireEvent.change(screen.getByLabelText('단계 1 설명'), {
    target: { value: '바뀐 첫 안내' },
  });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('저장된 새 제목');
  expect(screen.getByText('3단계')).toBeTruthy();
  expect(screen.getByRole('img', { name: '화면 2' }).getAttribute('src')).toBe('https://fixture.invalid/2.png');
  fireEvent.click(screen.getByRole('link', { name: '저장된 새 제목 플로 수정' }));
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('저장된 새 제목'));
  expect(screen.getByLabelText<HTMLInputElement>('단계 1 설명').value).toBe('바뀐 첫 안내');
  expect(screen.getByLabelText<HTMLInputElement>('단계 2 설명').value).toBe('기존 안내 1');
  expect(screen.getByLabelText('단계 3 설명')).toBeTruthy();
  expect(requests.filter(name => name === 'GetProductFlowsOnDetailSection')).toHaveLength(3);
  expect(requests.filter(name => name === 'GetProductFlowOnEditor')).toHaveLength(3);
  expect(
    client.readQuery({
      query: GetProductFlowsOnDetailSectionDocument,
      variables: { slug: 'beta' },
    })
  ).toEqual(betaList);
  expect(
    client.readQuery({
      query: GetProductFlowOnEditorDocument,
      variables: { id: 'flow-beta' },
    })
  ).toEqual(betaFlow);
});

it('retries only the read when the list fails after a successful creation', async () => {
  const { Harness, requests } = setup({ failSavedList: true });
  render(<Harness />);
  await screen.findByText('alpha 기존 플로');
  fireEvent.click(screen.getByRole('link', { name: '플로 추가' }));
  await screen.findByLabelText('제목');
  await waitFor(() => expect(screen.getByRole('button', { name: '단계 추가' }).matches(':disabled')).toBe(false));
  fireEvent.change(screen.getByLabelText('제목'), {
    target: { value: '한 번만 만든 플로' },
  });
  await addStep('화면 1');
  await addStep('화면 2');
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await screen.findByRole('button', { name: '저장' });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  await screen.findByText('한 번만 만든 플로');
  expect(requests.filter(name => name === 'CreateProductFlowOnEditor')).toHaveLength(1);
  expect(requests.filter(name => name === 'GetProductFlowsOnDetailSection')).toHaveLength(3);
  expect(notifications.show).not.toHaveBeenCalledWith(expect.objectContaining({ title: '저장 실패' }));
});

async function deleteFlowWithConfirm(trigger: HTMLElement) {
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: /플로를 삭제할까요/ });
  fireEvent.click(within(dialog).getByRole('button', { name: '플로 삭제' }));
}

function flowEditLinks() {
  return document.querySelectorAll('a[aria-label$=" 플로 수정"]');
}

it('카드 24개를 유지하며 실패한 추가 조회를 같은 커서로 다시 요청한다', async () => {
  const { Harness, pageRequests } = setup({
    extraFlows: 102,
    pageFailures: [2],
  });
  render(<Harness />);
  await screen.findByText('추가 플로 23');
  expect(flowEditLinks()).toHaveLength(24);
  expect(screen.queryByText('추가 플로 24')).toBeNull();

  fireEvent.click(screen.getByText('플로 더 보기', { selector: 'button' }));
  await screen.findByText('플로를 더 불러오지 못했습니다.');
  expect(flowEditLinks()).toHaveLength(24);

  fireEvent.click(screen.getByText('목록 다시 시도', { selector: 'button' }));
  await screen.findByText('추가 플로 47');
  expect(flowEditLinks()).toHaveLength(48);
  expect(pageRequests).toEqual([null, 'flow-alpha-023', 'flow-alpha-023']);
});

it('삭제 이후 이미 읽은 카드를 보존하고 마지막 페이지를 같은 경계로만 갱신한다', async () => {
  const { Harness, requests, pageRequests } = setup({
    extraFlows: 24,
    pageFailures: [3],
  });
  render(<Harness />);
  fireEvent.click(await screen.findByText('플로 더 보기', { selector: 'button' }));
  await screen.findByText('추가 플로 24');
  expect(screen.queryByText('플로 더 보기', { selector: 'button' })).toBeNull();

  // The deleted card is also the previous page's cursor.
  await deleteFlowWithConfirm(screen.getByLabelText('추가 플로 23 플로 삭제'));
  await screen.findByText('삭제 후 플로 목록을 갱신하지 못했습니다.');
  expect(screen.queryByText('추가 플로 23')).toBeNull();
  expect(flowEditLinks()).toHaveLength(24);

  fireEvent.click(screen.getByText('목록 다시 시도', { selector: 'button' }));
  await waitFor(() => expect(screen.queryByText('목록 다시 시도', { selector: 'button' })).toBeNull());
  expect(flowEditLinks()).toHaveLength(24);
  expect(screen.getByText('alpha 기존 플로')).toBeTruthy();
  expect(screen.getByText('추가 플로 24')).toBeTruthy();
  expect(pageRequests).toEqual([null, 'flow-alpha-023', 'flow-alpha-023', 'flow-alpha-023']);
  expect(requests.filter(name => name === 'DeleteProductFlowOnDetailSection')).toHaveLength(1);
});

it('첫 페이지에서 삭제하면 같은 상품의 첫 페이지를 빈 자리까지 채운다', async () => {
  const { Harness, pageRequests } = setup({ extraFlows: 24 });
  render(<Harness />);
  await screen.findByText('추가 플로 23');
  expect(screen.queryByText('추가 플로 24')).toBeNull();

  await deleteFlowWithConfirm(screen.getByLabelText('alpha 기존 플로 플로 삭제'));
  await screen.findByText('추가 플로 24');
  expect(flowEditLinks()).toHaveLength(24);
  expect(screen.queryByText('alpha 기존 플로')).toBeNull();
  expect(screen.queryByText('플로 더 보기', { selector: 'button' })).toBeNull();
  expect(pageRequests).toEqual([null, null]);
});

it('같은 상품의 화면 대체 텍스트를 저장하면 불러온 모든 페이지의 커버에 반영한다', async () => {
  const { Harness, client, pageRequests } = setup({ extraFlows: 24 });
  render(<Harness />);
  fireEvent.click(await screen.findByText('플로 더 보기', { selector: 'button' }));
  await screen.findByText('추가 플로 24');
  expect(screen.getAllByAltText('화면 1', { exact: true })).toHaveLength(25);

  await client.mutate({
    mutation: UpdateProductScreenshotOnDetailSectionDocument,
    variables: { input: { id: 'shot-1', imageAlt: '새 화면 설명' } },
  });
  await waitFor(() => expect(screen.getAllByAltText('새 화면 설명', { exact: true })).toHaveLength(25));
  expect(screen.queryByAltText('화면 1', { exact: true })).toBeNull();
  expect(pageRequests).toEqual([null, 'flow-alpha-023']);
});

it('여러 페이지에서 삭제한 뒤 목록을 다시 열면 첫 페이지의 남은 카드를 다시 조회한다', async () => {
  const { Harness, pageRequests } = setup({ extraFlows: 24 });
  const firstVisit = render(<Harness />);
  fireEvent.click(await screen.findByText('플로 더 보기', { selector: 'button' }));
  await screen.findByText('추가 플로 24');
  await deleteFlowWithConfirm(screen.getByLabelText('alpha 기존 플로 플로 삭제'));
  await waitFor(() => expect(screen.getByLabelText<HTMLButtonElement>('추가 플로 24 플로 삭제').disabled).toBe(false));

  firstVisit.unmount();
  render(<Harness />);
  await screen.findByText('추가 플로 24');
  expect(flowEditLinks()).toHaveLength(24);
  expect(screen.queryByText('플로 더 보기', { selector: 'button' })).toBeNull();
  expect(pageRequests).toEqual([null, 'flow-alpha-023', 'flow-alpha-023', null]);
});
