import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import {
  GetProductScreenshotsOnDetailSectionDocument,
  UpdateProductScreenshotOnDetailSectionDocument,
  UpdateProductScreenshotWithCaptureOnDetailSectionDocument,
} from '@darun/provider-graphql';
import { expect, it, vi } from 'vitest';
import { screenshotCaptureSchemaCompatibility } from '../features/products/screenshotCaptureSchemaCompatibility';

const fields = ['captureImageUrl', 'capturedOn', 'appVersion', 'screenLocale'];
const screenshot = {
  id: 'screen',
  imageUrl: '/screen.png',
  imageAlt: 'Saved screenshot',
  title: null,
  platform: 'WEB',
  screenType: 'HOME',
  uiElements: [],
};

it('구형 API에서 기존 목록과 수정은 동작하고 캡처 변경은 생략해 재시도하지 않는다', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const { operationName, query, variables } = JSON.parse(init.body);
    if (operationName === 'GetProductScreenshotsOnDetailSection') {
      expect(query).toContain('screenType');
      const unsupported = fields.filter(field => query.includes(field));
      if (unsupported.length) {
        return Response.json(
          {
            errors: unsupported.map(field => ({
              message: `Cannot query field "${field}" on type "Screenshot".`,
              extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            })),
          },
          { status: 400 }
        );
      }
      return Response.json({
        data: {
          tempProductBySlug: { id: 'app', coverScreenshot: { id: screenshot.id }, screenshots: [screenshot] },
        },
      });
    }
    if (operationName === 'UpdateProductScreenshotWithCaptureOnDetailSection') {
      expect(query).toContain('capturedOn');
      return Response.json(
        {
          errors: [
            {
              message: 'Cannot query field "capturedOn" on type "Screenshot".',
              extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            },
          ],
        },
        { status: 400 }
      );
    }
    expect(operationName).toBe('UpdateProductScreenshotOnDetailSection');
    expect(fields.every(field => !query.includes(field) && !Object.hasOwn(variables.input, field))).toBe(true);
    return Response.json({
      data: {
        updateProductScreenshot: { screenshot: { ...screenshot, imageAlt: variables.input.imageAlt } },
      },
    });
  });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: screenshotCaptureSchemaCompatibility.concat(new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch })),
  });
  try {
    const read = await client.query({
      query: GetProductScreenshotsOnDetailSectionDocument,
      variables: { slug: 'app' },
    });
    expect(read.data?.tempProductBySlug?.screenshots).toEqual([
      { ...screenshot, captureImageUrl: null, capturedOn: null, appVersion: null, screenLocale: null },
    ]);
    const input = { id: screenshot.id, imageAlt: 'Edited screenshot' };
    const edit = await client.mutate({
      mutation: UpdateProductScreenshotOnDetailSectionDocument,
      variables: { input },
    });
    expect(edit.data?.updateProductScreenshot.screenshot.imageAlt).toBe(input.imageAlt);
    await expect(
      client.mutate({
        mutation: UpdateProductScreenshotWithCaptureOnDetailSectionDocument,
        variables: { input: { ...input, capturedOn: null } },
      })
    ).rejects.toThrow('400');
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally {
    client.stop();
  }
});
