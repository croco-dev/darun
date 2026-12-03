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
  AllCompaniesOnAllCompanyListTableDocument,
  CorrectAdminCompanyOnCompanyDetailDocument,
  TempProductBySlugOnProductCompanyInfoDocument,
} from '@darun/provider-graphql';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CompanyDetail } from '../features/companies/CompanyDetail';

afterEach(cleanup);

function unmergedCompany(id: string) {
  return {
    request: { query: AdminCompanyMergeReceiptOnCompanyDetailDocument, variables: { id } },
    result: { data: { adminCompanyMergeReceipt: null } },
  };
}

it('구형 API에서도 연결된 서비스의 새 영향 목록을 보여 주고 기존 정정을 제출할 수 있다', async () => {
  const company = { __typename: 'Company', id: 'company', name: '기존 회사', type: '', address: '', startAt: null };
  const product = {
    __typename: 'AdminCompanyLinkedProduct',
    id: 'first',
    slug: 'first',
    name: '서비스 A',
    publishedAt: null,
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
    const save = screen.getByRole('button', { name: '정정 저장' });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('연결된 서비스 목록이 바뀌었습니다');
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
          name: '새 회사',
          type: '',
          address: '',
        }),
      ])
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('연결된 서비스 목록이 바뀌었습니다');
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
  const save = screen.getByRole('button', { name: '정정 저장' });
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
  expect(await screen.findByText('회사 정보를 정정했습니다.')).toBeVisible();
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
  const page = { __typename: 'CompanyPagination', totalCount: 1, totalPages: 1, companies: [company] } as const;
  const product = { __typename: 'Product', id: 'product', ownedCompany: company } as const;
  const cache = new InMemoryCache();
  cache.writeQuery({
    query: AllCompaniesOnAllCompanyListTableDocument,
    variables: { page: 1 },
    data: {
      allCompanies: { ...page, companies: [company] },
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
            name === 'AllCompaniesOnAllCompanyListTable'
              ? { allCompanies: { ...page, companies: [newCompany] } }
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
      expect.arrayContaining(['AllCompaniesOnAllCompanyListTable', 'TempProductBySlugOnProductCompanyInfo'])
    );
  } finally {
    view.unmount();
    client.stop();
  }
});
