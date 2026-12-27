import { InMemoryCache } from '@apollo/client';
import { MockedProvider } from '@apollo/client/testing/react';
import { TempProductBySlugOnProductCompanyInfoDocument } from '@darun/provider-graphql';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductCompanyInfo } from '../ProductCompanyInfo';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function renderCompany(startAt: string | null) {
  const company = { __typename: 'Company', id: 'company', name: '회사', type: '법인', address: null, startAt };
  render(
    <MockedProvider
      cache={new InMemoryCache()}
      mocks={[
        {
          request: { query: TempProductBySlugOnProductCompanyInfoDocument, variables: { slug: 'sample' } },
          result: { data: { tempProductBySlug: { __typename: 'Product', id: 'product', ownedCompany: company } } },
        },
      ]}
    >
      <ProductCompanyInfo slug="sample" />
    </MockedProvider>
  );
}

describe.each(['America/Los_Angeles', 'UTC', 'Asia/Seoul'])('%s에서 본 회사 설립일', timeZone => {
  it.each([
    ['2008-12-31T15:00:00.000Z', '2009. 01. 01.'],
    ['2010-08-10T00:00:00.000Z', '2010. 08. 10.'],
  ])('%s를 서울 날짜 %s로 보여 준다', async (startAt, shown) => {
    vi.stubEnv('TZ', timeZone);
    renderCompany(startAt);
    expect(await screen.findByText(`법인 · ${shown} 설립`)).toBeTruthy();
  });
});

it('설립일이 없으면 유형만 보여 준다', async () => {
  renderCompany(null);
  expect(await screen.findByText('법인')).toBeTruthy();
});
