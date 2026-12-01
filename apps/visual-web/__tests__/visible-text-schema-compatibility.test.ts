import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { VisualScreenshotOnDetailDocument } from '@darun/provider-graphql';
import { expect, it, vi } from 'vitest';
import { visibleTextSchemaCompatibility } from '../features/screenshots/visibleTextSchemaCompatibility';

const screenshot = {
  __typename: 'VisualScreenshot',
  id: 'checkout-screen',
  imageUrl: '/checkout.png',
  imageAlt: '결제 화면',
  title: '결제',
  platform: 'WEB',
  screenType: 'CHECKOUT',
  product: {
    __typename: 'Product',
    id: 'checkout',
    slug: 'checkout',
    name: '결제',
    summary: '',
    logoUrl: '/logo.png',
  },
};

const missingField = {
  message: 'Cannot query field "visibleText" on type "VisualScreenshot".',
  extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
};

function detailClient(fetch: typeof globalThis.fetch) {
  return new ApolloClient({
    cache: new InMemoryCache(),
    link: visibleTextSchemaCompatibility.concat(new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch })),
  });
}

it.each([400, 200])('응답 상태 %s에서 아직 문구 필드가 없는 API로도 기존 화면 상세를 읽는다', async status => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const request = JSON.parse(init.body);
    expect(request.variables).toEqual({ id: screenshot.id });
    expect(request.operationName).toBe('VisualScreenshotOnDetail');
    return request.query.includes('visibleText')
      ? Response.json({ errors: [missingField] }, { status })
      : Response.json({ data: { visualScreenshot: screenshot } });
  });
  const client = detailClient(fetch);
  try {
    const result = await client.query({ query: VisualScreenshotOnDetailDocument, variables: { id: screenshot.id } });
    expect(result.data?.visualScreenshot).toEqual({ ...screenshot, visibleText: null });
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    client.stop();
  }
});

it('현재 API의 화면 문구를 그대로 반환하고 다른 검증 오류는 재시도하지 않는다', async () => {
  const visibleText = '다음 화면으로 계속';
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ data: { visualScreenshot: { ...screenshot, visibleText } } }))
    .mockResolvedValueOnce(
      Response.json(
        { errors: [{ ...missingField, message: 'Cannot query field "imageAlt" on type "VisualScreenshot".' }] },
        { status: 400 }
      )
    );
  const client = detailClient(fetch);
  try {
    const result = await client.query({
      query: VisualScreenshotOnDetailDocument,
      variables: { id: screenshot.id },
      fetchPolicy: 'no-cache',
    });
    expect(result.data?.visualScreenshot?.visibleText).toBe(visibleText);
    await expect(
      client.query({
        query: VisualScreenshotOnDetailDocument,
        variables: { id: screenshot.id },
        fetchPolicy: 'no-cache',
      })
    ).rejects.toThrow('400');
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    client.stop();
  }
});
