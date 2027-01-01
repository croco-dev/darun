// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ServerError } from '@apollo/client/errors';
import { ApolloProvider } from '@apollo/client/react';
import { MockedProvider } from '@apollo/client/testing/react';
import { AllCompanyListTable } from '@darun/companies-feature';
import { ProductCompanyInfo } from '@darun/products-feature';
import {
  AdminCompanyDetailOnCompanyDetailDocument,
  AdminCompanyMergeReceiptOnCompanyDetailDocument,
  AdminCompaniesOnAllCompanyListTableDocument,
  CompanyCorrectionFieldsFragmentDoc,
  CorrectAdminCompanyOnCompanyDetailDocument,
  makeFragmentData,
  TempProductBySlugOnProductCompanyInfoDocument,
} from '@darun/provider-graphql';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompanyDetail } from '../features/companies/CompanyDetail';
import { companyDetailSchemaCompatibility } from '../features/companies/companyDetailSchemaCompatibility';

const refreshPage = vi.hoisted(() => vi.fn());
vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useRouter: () => ({ refresh: refreshPage }),
  useSearchParams: () => new URLSearchParams(),
  useReplaceSearchParams: () => () => {},
}));

afterEach(cleanup);

function blocksLeaving() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function unmergedCompany(id: string) {
  return {
    request: { query: AdminCompanyMergeReceiptOnCompanyDetailDocument, variables: { id } },
    result: { data: { adminCompanyMergeReceipt: null } },
  };
}

it('이전 정정 이력 조회에 실패해도 같은 버전에서 재시도하고, 새 정정이 도착해도 읽은 기록을 보존한다', async () => {
  const company = { __typename: 'Company', id: 'company', name: '회사', type: '', address: '', startAt: null } as const;
  const values = {
    __typename: 'AdminCompanyCorrectionValues',
    name: '회사',
    type: '',
    address: '',
    startAt: null,
  } as const;
  const records = (from: number, to: number) =>
    Array.from({ length: from - to + 1 }, (_, index) => {
      const version = from - index;
      return makeFragmentData(
        {
          __typename: 'AdminCompanyCorrection',
          version,
          actorId: 'fixture-actor',
          memo: `정정 메모 ${version}`,
          referenceUrl: `https://example.com/records/${version}`,
          correctedAt: '2026-11-01T00:00:00.000Z',
          previous: values,
          current: values,
        },
        CompanyCorrectionFieldsFragmentDoc
      );
    });
  const detailData = (version: number) => ({
    adminCompanyDetail: {
      __typename: 'AdminCompanyDetail',
      company,
      version,
      linkedProductRevision: 'fixture',
      linkedProducts: [],
      corrections: records(version, version - 49),
    },
  });
  const pageRequests: unknown[] = [];
  let completeRetry: (() => void) | undefined;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'AdminCompanyDetailOnCompanyDetail') {
            observer.next({ data: detailData(103) });
          } else if (operation.operationName === 'AdminCompanyMergeReceiptOnCompanyDetail') {
            observer.next({ data: { adminCompanyMergeReceipt: null } });
          } else if (operation.operationName === 'AdminCompanyOlderCorrectionsOnCompanyDetail') {
            pageRequests.push(operation.variables);
            if (pageRequests.length === 1) {
              observer.error(new Error('Fixture network error'));
              return;
            }
            const sendPage = (from: number, to: number, hasMore: boolean) => {
              observer.next({
                data: {
                  adminCompanyOlderCorrections: {
                    __typename: 'AdminCompanyCorrectionPage',
                    corrections: records(from, to),
                    hasMore,
                  },
                },
              });
              observer.complete();
            };
            if (pageRequests.length === 2) {
              completeRetry = () => sendPage(53, 4, true);
              return;
            }
            const beforeVersion = operation.variables.beforeVersion as number;
            sendPage(beforeVersion - 1, Math.max(beforeVersion - 50, 1), beforeVersion > 51);
          }
          observer.complete();
        })
    ),
  });
  const view = render(
    <ApolloProvider client={client}>
      <CompanyDetail id={company.id} />
    </ApolloProvider>
  );

  try {
    const buttonName = /이전 수정 .*보기/;
    const button = await screen.findByRole('button', { name: buttonName });
    const list = screen.getByRole('list');
    expect(list.children).toHaveLength(50);
    expect(within(list).getAllByText('2026-11-01 09:00 KST')).toHaveLength(50);
    expect(pageRequests).toHaveLength(0);
    fireEvent.click(button);
    expect(await screen.findByText('이전 수정 이력을 불러오지 못했습니다.')).toBeVisible();
    expect(list.children).toHaveLength(50);

    client.writeQuery({
      query: AdminCompanyDetailOnCompanyDetailDocument,
      variables: { id: company.id },
      data: detailData(104),
    });
    expect(await screen.findByText('정정 메모 104')).toBeVisible();
    expect(screen.getByText('정정 메모 54')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /이전 수정 .*다시/ }));
    await waitFor(() => expect(completeRetry).toBeDefined());
    completeRetry!();
    expect(await screen.findByText('정정 메모 4')).toBeVisible();
    expect(list.children).toHaveLength(101);

    client.writeQuery({
      query: AdminCompanyDetailOnCompanyDetailDocument,
      variables: { id: company.id },
      data: detailData(155),
    });
    expect(await screen.findByText('정정 메모 155')).toBeVisible();
    expect(screen.getByText('정정 메모 4')).toBeVisible();
    fireEvent.click(await screen.findByRole('button', { name: buttonName }));
    expect(await screen.findByText('정정 메모 105')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: buttonName }));
    expect(await screen.findByText('정정 메모 1')).toBeVisible();
    expect(Array.from(list.querySelectorAll('a'), link => link.getAttribute('href'))).toEqual(
      Array.from({ length: 155 }, (_, index) => `https://example.com/records/${155 - index}`)
    );
    expect(pageRequests).toEqual([
      { id: company.id, beforeVersion: 54 },
      { id: company.id, beforeVersion: 54 },
      { id: company.id, beforeVersion: 106 },
      { id: company.id, beforeVersion: 4 },
    ]);
    expect(screen.queryByRole('button', { name: buttonName })).not.toBeInTheDocument();
  } finally {
    view.unmount();
    client.stop();
  }
});

it('회사 통합을 지원하지 않는 API에서도 바뀐 영향 목록을 확인하고 정정을 다시 제출한다', async () => {
  const company = { __typename: 'Company', id: 'company', name: '기존 회사', type: '', address: '', startAt: null };
  const product = {
    __typename: 'AdminCompanyLinkedProduct',
    id: 'first',
    slug: 'first',
    name: '서비스 A',
    publishedAt: null,
    visibilityPaused: false,
  };
  const updatedProducts = [
    { ...product, publishedAt: '2026-11-01T00:00:00.000Z' },
    { ...product, id: 'second', slug: 'second', name: '서비스 B' },
  ];
  let reads = 0;
  const submissions: unknown[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'AdminCompanyDetailOnCompanyDetail') {
            observer.next({
              data: {
                adminCompanyDetail: {
                  __typename: 'AdminCompanyDetail',
                  company,
                  version: 0,
                  corrections: [],
                  linkedProductRevision: reads === 0 ? 'opened' : submissions.length === 0 ? 'changed' : 'latest',
                  linkedProducts: ++reads === 1 ? [product] : updatedProducts,
                },
              },
            });
          } else if (operation.operationName === 'AdminCompanyMergeReceiptOnCompanyDetail') {
            observer.error(
              new ServerError('Response not successful', {
                response: new Response(null, { status: 400 }),
                bodyText: JSON.stringify({
                  errors: [
                    {
                      message: 'Cannot query field "adminCompanyMergeReceipt" on type "Query".',
                      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                    },
                  ],
                }),
              })
            );
          } else {
            submissions.push(operation.variables.input);
            observer.next({
              errors: [
                submissions.length === 1
                  ? { message: '영향 변경', extensions: { code: 'COMPANY_CORRECTION_IMPACT_CHANGED' } }
                  : { message: '시험용 저장 실패' },
              ],
            });
          }
          observer.complete();
        })
    ),
  });

  const view = render(
    <ApolloProvider client={client}>
      <CompanyDetail id={company.id} />
    </ApolloProvider>
  );
  try {
    const name = await screen.findByRole('textbox', { name: '회사 이름' });
    fireEvent.change(name, { target: { value: '새 회사' } });
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('연결된 서비스 목록이나 공개 상태가 바뀌었습니다');
    expect(screen.getByRole('heading', { name: '연결된 서비스 2개' })).toBeVisible();
    expect(within(screen.getByRole('link', { name: '서비스 A' }).parentElement!).getByText('발행')).toBeVisible();
    expect(submissions).toHaveLength(0);
    expect(name).toHaveValue('새 회사');

    fireEvent.click(save);
    await waitFor(() =>
      expect(submissions).toEqual([
        expect.objectContaining({
          id: company.id,
          expectedVersion: 0,
          expectedLinkedProductRevision: 'changed',
          confirmedLinkedProductVisibility: true,
          name: '새 회사',
          type: '',
          address: '',
        }),
      ])
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('연결된 서비스 목록이나 공개 상태가 바뀌었습니다');
    expect(name).toHaveValue('새 회사');

    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('시험용 저장 실패');
    expect(submissions[1]).toMatchObject({ expectedLinkedProductRevision: 'latest' });
    expect(name).toHaveValue('새 회사');
    expect(screen.queryByRole('heading', { name: '중복 회사 통합' })).toBeNull();
  } finally {
    view.unmount();
    client.stop();
  }
});

it('구형 API에서도 회사 정보를 읽고 작성하며 공개 상태를 읽어 온 뒤에만 정정할 수 있다', async () => {
  const company = {
    __typename: 'Company',
    id: 'company',
    name: '기존 회사',
    type: '주식회사',
    address: '서울',
    startAt: null,
  };
  const product = {
    __typename: 'AdminCompanyLinkedProduct',
    id: 'a',
    slug: 'a',
    name: '서비스 A',
    publishedAt: '2026-11-01T00:00:00.000Z',
  };
  const mutations: unknown[] = [];
  let schemaUpgraded = false;
  const transport = new ApolloLink(
    operation =>
      new Observable(observer => {
        const name = operation.operationName;
        if (name === 'AdminCompanyDetailOnCompanyDetail' && !schemaUpgraded) {
          observer.error(
            new ServerError('Response not successful', {
              response: new Response(null, { status: 400 }),
              bodyText: JSON.stringify({
                errors: [
                  {
                    message: 'Cannot query field "visibilityPaused" on type "AdminCompanyLinkedProduct".',
                    extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                  },
                ],
              }),
            })
          );
        } else if (name === 'AdminCompanyDetailOnCompanyDetail' || name === 'AdminCompanyDetailWithoutVisibility') {
          observer.next({
            data: {
              adminCompanyDetail: {
                __typename: 'AdminCompanyDetail',
                company,
                version: 0,
                linkedProductRevision: schemaUpgraded ? 'upgraded' : 'legacy',
                linkedProducts: [schemaUpgraded ? { ...product, visibilityPaused: true } : product],
                corrections: [],
              },
            },
          });
        } else if (name === 'AdminCompanyMergeReceiptOnCompanyDetail') {
          observer.next({ data: { adminCompanyMergeReceipt: null } });
        } else if (name === 'CorrectAdminCompanyOnCompanyDetail') {
          mutations.push(operation.variables.input);
          observer.next({ errors: [{ message: '시험용 저장 응답' }] });
        }
        observer.complete();
      })
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([companyDetailSchemaCompatibility, transport]),
  });
  const view = render(
    <ApolloProvider client={client}>
      <CompanyDetail id={company.id} />
    </ApolloProvider>
  );

  try {
    const name = await screen.findByRole('textbox', { name: '회사 이름' });
    expect(screen.getByText('공개 상태 확인 불가')).toBeVisible();
    expect(screen.getByRole('heading', { name: '수정 이력' })).toBeVisible();
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.change(name, { target: { value: '새 회사' } });
    expect(save).toBeDisabled();
    expect(mutations).toHaveLength(0);

    schemaUpgraded = true;
    fireEvent.click(screen.getByRole('button', { name: '공개 상태 다시 확인' }));
    expect(await screen.findByText('공개 중지')).toBeVisible();
    expect(name).toHaveValue('새 회사');
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('시험용 저장 응답');
    expect(mutations).toEqual([
      expect.objectContaining({
        name: '새 회사',
        expectedLinkedProductRevision: 'upgraded',
        confirmedLinkedProductVisibility: true,
      }),
    ]);
  } finally {
    view.unmount();
    client.stop();
  }
});

it('공개 상태가 달라지면 작성 내용을 보존하고 바뀐 영향을 확인한 뒤 한 번만 저장한다', async () => {
  const company = {
    __typename: 'Company',
    id: 'company',
    name: '기존 회사',
    type: '주식회사',
    address: '서울',
    startAt: null,
  };
  const request = { query: AdminCompanyDetailOnCompanyDetailDocument, variables: { id: company.id } };
  const publishedAt = '2026-11-01T00:00:00.000Z';
  const product = { __typename: 'AdminCompanyLinkedProduct', id: 'a', slug: 'a', name: '서비스 A', publishedAt };
  const detail = (linkedProductRevision: string, visibilityPaused: boolean) => ({
    data: {
      adminCompanyDetail: {
        __typename: 'AdminCompanyDetail',
        company,
        version: 0,
        linkedProductRevision,
        linkedProducts: [
          { ...product, visibilityPaused },
          { ...product, id: 'b', slug: 'b', name: '서비스 B', visibilityPaused: false },
          { ...product, id: 'c', slug: 'c', name: '서비스 C', publishedAt: null, visibilityPaused: false },
        ],
        corrections: [],
      },
    },
  });
  const previous = {
    __typename: 'AdminCompanyCorrectionValues',
    name: company.name,
    type: company.type,
    address: company.address,
    startAt: company.startAt,
  };
  const companyName = '정정한 회사';
  const memo = '등기 변경';
  let submissions = 0;

  render(
    <MockedProvider
      mocks={[
        unmergedCompany(company.id),
        { request, result: detail('paused', true) },
        { request, result: detail('visible', false), maxUsageCount: 2 },
        {
          request: {
            query: CorrectAdminCompanyOnCompanyDetailDocument,
            variables: {
              input: {
                id: company.id,
                expectedVersion: 0,
                expectedLinkedProductRevision: 'visible',
                confirmedLinkedProductVisibility: true,
                name: companyName,
                type: company.type,
                address: company.address,
                memo,
                referenceUrl: '',
              },
            },
          },
          result: () => {
            submissions += 1;
            return {
              data: {
                correctAdminCompany: {
                  __typename: 'AdminCompanyCorrectionPayload',
                  company: { ...company, name: companyName },
                  version: 1,
                  correction: {
                    __typename: 'AdminCompanyCorrection',
                    version: 1,
                    actorId: 'admin',
                    previous,
                    current: { ...previous, name: companyName },
                    memo,
                    referenceUrl: null,
                    correctedAt: publishedAt,
                  },
                },
              },
            };
          },
        },
      ]}
    >
      <CompanyDetail id={company.id} />
    </MockedProvider>
  );

  const nameInput = await screen.findByRole('textbox', { name: '회사 이름' });
  const memoInput = screen.getByRole('textbox', { name: '수정 메모 선택' });
  const productRow = (name: string) => within(screen.getByRole('link', { name }).closest('li')!);
  expect(productRow('서비스 A').getByText('공개 중지', { exact: true })).toBeVisible();
  expect(productRow('서비스 B').getByText('발행', { exact: true })).toBeVisible();
  expect(productRow('서비스 C').getByText('미발행', { exact: true })).toBeVisible();
  expect(blocksLeaving()).toBe(false);

  fireEvent.change(nameInput, { target: { value: companyName } });
  fireEvent.change(memoInput, { target: { value: memo } });
  expect(blocksLeaving()).toBe(true);
  const save = screen.getByRole('button', { name: '저장' });
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('연결된 서비스 목록이나 공개 상태가 바뀌었습니다');
  expect(productRow('서비스 A').getByText('발행', { exact: true })).toBeVisible();
  expect(nameInput).toHaveValue(companyName);
  expect(memoInput).toHaveValue(memo);
  expect(submissions).toBe(0);

  refreshPage.mockClear();
  fireEvent.click(save);
  expect(await screen.findByRole('status')).toHaveTextContent('회사 정보를 수정했습니다.');
  expect(submissions).toBe(1);
  // The server-rendered page header still shows the old company name until the page refreshes.
  expect(refreshPage).toHaveBeenCalledTimes(1);
  expect(save).toBeDisabled();
  expect(blocksLeaving()).toBe(false);
});

it('같은 날짜에 저장된 설립일의 시각 변경을 정정 이력에서 표시한다', async () => {
  const previous = {
    __typename: 'AdminCompanyCorrectionValues',
    name: '기존 회사',
    type: '주식회사',
    address: '서울',
    startAt: '1995-10-03T00:00:00.000Z',
  };
  const current = { ...previous, startAt: '1995-10-03T12:34:56.789Z' };
  const id = 'company';
  render(
    <MockedProvider
      mocks={[
        unmergedCompany(id),
        {
          request: { query: AdminCompanyDetailOnCompanyDetailDocument, variables: { id } },
          result: {
            data: {
              adminCompanyDetail: {
                __typename: 'AdminCompanyDetail',
                company: { ...current, __typename: 'Company', id },
                version: 1,
                linkedProductRevision: 'current',
                linkedProducts: [],
                corrections: [
                  {
                    __typename: 'AdminCompanyCorrection',
                    version: 1,
                    actorId: 'fixture-admin',
                    memo: null,
                    referenceUrl: null,
                    correctedAt: '2026-11-02T00:00:00.000Z',
                    previous,
                    current,
                  },
                ],
              },
            },
          },
        },
      ]}
    >
      <CompanyDetail id={id} />
    </MockedProvider>
  );
  expect(await screen.findByText('변경 전 1995-10-03T00:00:00.000Z')).toBeVisible();
  expect(screen.getByText('변경 후 1995-10-03T12:34:56.789Z')).toBeVisible();
  expect(screen.getByLabelText('설립일')).toHaveValue('1995-10-03');
});

it('정정 이력에서 한국 자정과 UTC 자정으로 저장된 설립일을 모두 입력한 날짜로 표시한다', async () => {
  const previous = {
    __typename: 'AdminCompanyCorrectionValues',
    name: '기존 회사',
    type: '주식회사',
    address: '서울',
    startAt: '2008-12-31T15:00:00.000Z',
  };
  const current = { ...previous, startAt: '2009-01-02T00:00:00.000Z' };
  const id = 'company';
  render(
    <MockedProvider
      mocks={[
        unmergedCompany(id),
        {
          request: { query: AdminCompanyDetailOnCompanyDetailDocument, variables: { id } },
          result: {
            data: {
              adminCompanyDetail: {
                __typename: 'AdminCompanyDetail',
                company: { ...current, __typename: 'Company', id },
                version: 1,
                linkedProductRevision: 'current',
                linkedProducts: [],
                corrections: [
                  {
                    __typename: 'AdminCompanyCorrection',
                    version: 1,
                    actorId: 'fixture-admin',
                    memo: null,
                    referenceUrl: null,
                    correctedAt: '2026-11-02T00:00:00.000Z',
                    previous,
                    current,
                  },
                ],
              },
            },
          },
        },
      ]}
    >
      <CompanyDetail id={id} />
    </MockedProvider>
  );
  expect(await screen.findByText('변경 전 2009. 01. 01.')).toBeVisible();
  expect(screen.getByText('변경 후 2009. 01. 02.')).toBeVisible();
  expect(screen.getByLabelText('설립일')).toHaveValue('2009-01-02');
});

it.each(['UTC', 'Asia/Seoul', 'America/Los_Angeles'])(
  '%s 수정 창은 한국 자정으로 저장된 설립일을 서울 날짜로 열고, 이름만 고쳐 저장하면 설립일을 보내지 않는다',
  async timeZone => {
    vi.stubEnv('TZ', timeZone);
    const company = {
      __typename: 'Company',
      id: 'company',
      name: '기존 회사',
      type: '주식회사',
      address: '서울',
      startAt: '2008-12-31T15:00:00.000Z',
    };
    const submissions: Record<string, unknown>[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName === 'AdminCompanyDetailOnCompanyDetail') {
              observer.next({
                data: {
                  adminCompanyDetail: {
                    __typename: 'AdminCompanyDetail',
                    company,
                    version: 0,
                    linkedProductRevision: 'current',
                    linkedProducts: [],
                    corrections: [],
                  },
                },
              });
            } else if (operation.operationName === 'AdminCompanyMergeReceiptOnCompanyDetail') {
              observer.next({ data: { adminCompanyMergeReceipt: null } });
            } else {
              submissions.push(operation.variables.input);
              observer.next({ errors: [{ message: '시험용 저장 실패' }] });
            }
            observer.complete();
          })
      ),
    });
    const view = render(
      <ApolloProvider client={client}>
        <CompanyDetail id={company.id} />
      </ApolloProvider>
    );
    try {
      const startAt = await screen.findByLabelText('설립일');
      expect(startAt).toHaveValue('2009-01-01');
      const save = screen.getByRole('button', { name: '저장' });
      fireEvent.change(screen.getByRole('textbox', { name: '회사 이름' }), { target: { value: '새 회사' } });
      fireEvent.click(save);
      await waitFor(() => expect(submissions).toHaveLength(1));
      expect(submissions[0]).toMatchObject({ name: '새 회사' });
      expect(submissions[0].startAt).toBeUndefined();

      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.change(startAt, { target: { value: '2009-01-02' } });
      fireEvent.click(save);
      await waitFor(() => expect(submissions).toHaveLength(2));
      expect(submissions[1].startAt).toBe('2009-01-02T00:00:00.000Z');
    } finally {
      view.unmount();
      client.stop();
      vi.unstubAllEnvs();
    }
  }
);

it('기존 이름의 공백만 바꾼 초안은 먼저 정정된 이름을 유지하고 주소와 이력을 저장한다', async () => {
  const company = {
    __typename: 'Company',
    id: 'company',
    name: '기존 회사 ',
    type: '주식회사',
    address: '서울',
    startAt: null,
  };
  const request = { query: AdminCompanyDetailOnCompanyDetailDocument, variables: { id: company.id } };
  const latestName = '먼저 정정한 회사';
  const detailFor = (name: string, version: number) => ({
    data: {
      adminCompanyDetail: {
        __typename: 'AdminCompanyDetail',
        company: { ...company, name },
        version,
        linkedProductRevision: 'current',
        linkedProducts: [],
        corrections: [],
      },
    },
  });
  const previous = {
    __typename: 'AdminCompanyCorrectionValues',
    name: latestName,
    type: company.type,
    address: company.address,
    startAt: company.startAt,
  };
  render(
    <MockedProvider
      mocks={[
        unmergedCompany(company.id),
        { request, result: detailFor(company.name, 0) },
        { request, result: detailFor(latestName, 1), maxUsageCount: 3 },
        {
          request: {
            query: CorrectAdminCompanyOnCompanyDetailDocument,
            variables: {
              input: {
                id: company.id,
                expectedVersion: 1,
                expectedLinkedProductRevision: 'current',
                name: latestName,
                type: company.type,
                address: '부산',
                memo: '',
                referenceUrl: '',
              },
            },
          },
          result: {
            data: {
              correctAdminCompany: {
                __typename: 'AdminCompanyCorrectionPayload',
                company: { ...company, name: latestName, address: '부산' },
                version: 2,
                correction: {
                  __typename: 'AdminCompanyCorrection',
                  version: 2,
                  actorId: 'fixture-admin',
                  memo: null,
                  referenceUrl: null,
                  correctedAt: '2026-11-02T00:00:00.000Z',
                  previous,
                  current: { ...previous, address: '부산' },
                },
              },
            },
          },
        },
      ]}
    >
      <CompanyDetail id={company.id} />
    </MockedProvider>
  );
  const name = await screen.findByRole('textbox', { name: '회사 이름' });
  const address = screen.getByRole('textbox', { name: '주소' });
  const save = screen.getByRole('button', { name: '저장' });
  fireEvent.change(name, { target: { value: `${company.name} ` } });
  fireEvent.change(address, { target: { value: '부산' } });
  expect(screen.getByText('변경 후 부산')).toBeVisible();
  expect(screen.queryByText('변경 후 기존 회사')).toBeNull();

  fireEvent.click(save);
  const review = await screen.findByRole('button', { name: '최신 정보 확인' });
  expect(save).toBeDisabled();
  expect(screen.queryByText('변경 후 기존 회사')).toBeNull();
  fireEvent.click(review);
  await waitFor(() => expect(name).toHaveValue(latestName));
  expect(address).toHaveValue('부산');

  fireEvent.click(save);
  expect(await screen.findByText('회사 정보를 수정했습니다.')).toBeVisible();
  expect(name).toHaveValue(latestName);
  expect(address).toHaveValue('부산');
  expect(save).toBeDisabled();
  const history = screen.getByRole('list');
  expect(within(history).getByText('관리자 fixture-admin')).toBeVisible();
  expect(within(history).getByText('변경 전 서울')).toBeVisible();
  expect(within(history).getByText('변경 후 부산')).toBeVisible();
  expect(within(history).queryByText('회사 이름')).toBeNull();
});

it('회사 목록과 서비스 운영사 패널을 다시 열면 기존 Apollo 캐시의 회사 정보를 갱신한다', async () => {
  const company = {
    __typename: 'Company',
    id: 'company',
    name: '기존 회사',
    type: '',
    address: '',
    startAt: null,
  } as const;
  const newCompany = { ...company, name: '새 회사' };
  const page = (node: typeof company | typeof newCompany) => ({
    __typename: 'CompanyConnection',
    totalCount: 1,
    pageInfo: { __typename: 'PageInfo', endCursor: 'cursor', hasNextPage: false },
    edges: [{ __typename: 'CompanyEdge', node }],
  });
  const product = { __typename: 'Product', id: 'product', ownedCompany: company } as const;
  const cache = new InMemoryCache();
  cache.writeQuery({
    query: AdminCompaniesOnAllCompanyListTableDocument,
    variables: { first: 50, after: null },
    data: {
      adminCompanies: page(company),
    },
  });
  cache.writeQuery({
    query: TempProductBySlugOnProductCompanyInfoDocument,
    variables: { slug: 'product' },
    data: {
      tempProductBySlug: product,
    },
  });
  const requests: string[] = [];
  const client = new ApolloClient({
    cache,
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const name = operation.operationName ?? '';
          requests.push(name);
          const data =
            name === 'AdminCompaniesOnAllCompanyListTable'
              ? { adminCompanies: page(newCompany) }
              : { tempProductBySlug: { ...product, ownedCompany: newCompany } };
          observer.next({ data });
          observer.complete();
        })
    ),
  });
  const view = render(
    <ApolloProvider client={client}>
      <AllCompanyListTable />
      <ProductCompanyInfo slug="product" />
    </ApolloProvider>
  );
  try {
    await waitFor(() => expect(screen.getAllByRole('link', { name: '새 회사' })).toHaveLength(2));
    expect(requests).toEqual(
      expect.arrayContaining(['AdminCompaniesOnAllCompanyListTable', 'TempProductBySlugOnProductCompanyInfo'])
    );
  } finally {
    view.unmount();
    client.stop();
  }
});
