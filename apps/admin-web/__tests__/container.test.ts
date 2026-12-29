import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import {
  AddProductScreenshotOnNewProductScreenshotFormDocument,
  DeleteProductScreenshotOnDetailSectionDocument,
  EditProductOnEditProductDescriptionDocument,
} from '@darun/provider-graphql';
import { describe, expect, it, vi } from 'vitest';
import { container, createAuthService, shouldRetryOperation } from '../app/container';

describe('admin-web container', () => {
  it('스크린샷 등록 ID를 구버전 API도 받을 수 있는 GraphQL 요청 확장에 넣는다', async () => {
    const fetch = vi.fn(async (_uri: unknown, options: RequestInit) => {
      const payload = JSON.parse(options.body as string);
      expect(payload.variables).toEqual({
        slug: 'fixture',
        input: { imageUrl: 'https://fixture.invalid/screenshot.png', imageAlt: '검색 결과' },
      });
      expect(payload.extensions?.screenshotRegistrationId).toBe('44e604c9-d1f9-4958-a311-50b05ed94437');
      expect(payload.extensions?.darunExpectedDescriptionHash).toBeUndefined();
      return Response.json({ data: { addProductScreenshot: { product: { id: 'fixture', screenshots: [] } } } });
    });
    vi.stubGlobal('fetch', fetch);
    try {
      const result = await container.apolloClient.mutate({
        mutation: AddProductScreenshotOnNewProductScreenshotFormDocument,
        variables: {
          slug: 'fixture',
          input: { imageUrl: 'https://fixture.invalid/screenshot.png', imageAlt: '검색 결과' },
        },
        context: { screenshotRegistrationId: '44e604c9-d1f9-4958-a311-50b05ed94437' },
      });
      expect(result.data?.addProductScreenshot.product?.id).toBe('fixture');
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('기준 본문이 없는 소개 편집은 null 기준을 요청 확장에 전달한다', async () => {
    const fetch = vi.fn(async (_uri: unknown, options: RequestInit) => {
      const payload = JSON.parse(options.body as string);
      expect(payload.variables).toEqual({ slug: 'fixture', input: { description: '<p>새 소개</p>' } });
      expect(payload.extensions?.darunExpectedDescriptionHash).toBeNull();
      expect(payload.extensions?.screenshotRegistrationId).toBeUndefined();
      return Response.json({ data: { editProduct: { product: { id: 'fixture', description: '<p>새 소개</p>' } } } });
    });
    vi.stubGlobal('fetch', fetch);
    try {
      const result = await container.apolloClient.mutate({
        mutation: EditProductOnEditProductDescriptionDocument,
        variables: { slug: 'fixture', input: { description: '<p>새 소개</p>' } },
        context: { darunExpectedDescriptionHash: null },
      });
      expect(result.data?.editProduct.product.description).toBe('<p>새 소개</p>');
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('container exports stable singleton instances', () => {
    expect(container.authService).toBe(container.authService);
    expect(container.httpLink).toBe(container.httpLink);
    expect(container.apolloClient).toBe(container.apolloClient);
  });

  it('createAuthService returns a fresh instance on each call', () => {
    const first = createAuthService();
    const second = createAuthService();

    expect(first).not.toBe(second);
    expect(first).not.toBe(container.authService);
  });

  it('preserves the GraphQL error through the admin link chain when an entry is null', async () => {
    const errors = [null, { message: 'Session timeout', path: ['health'], extensions: { code: 'SESSION' } }];
    const fetch = vi.fn(async () => Response.json({ errors }));
    vi.stubGlobal('fetch', fetch);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const error = await container.apolloClient
        .query({
          query: gql`
            query AdminErrorFixture {
              health
            }
          `,
          fetchPolicy: 'no-cache',
        })
        .catch((error: unknown) => error);

      expect(fetch).toHaveBeenCalledOnce();
      expect(CombinedGraphQLErrors.is(error)).toBe(true);
      expect(error).toMatchObject({ message: 'Session timeout', errors });
      expect(log).toHaveBeenCalledWith(expect.stringContaining('[code: SESSION] Session timeout'));
    } finally {
      log.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it.each([
    [
      'product-screenshot/used-by-features',
      '연결된 기능에서 화면을 먼저 해제해 주세요. 연결된 기능: 미발행 기능',
      '미발행 기능',
    ],
    ['product-screenshot/in-use', '연결된 플로에서 화면을 먼저 빼 주세요. 연결된 플로: 미발행 플로', '미발행 플로'],
  ])('keeps referring names in the %s error without logging them', async (code, message, name) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          errors: [{ message, path: ['deleteProductScreenshot'], extensions: { code } }],
        })
      )
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(
        container.apolloClient.mutate({
          mutation: DeleteProductScreenshotOnDetailSectionDocument,
          variables: { id: 'fixture-screen' },
        })
      ).rejects.toMatchObject({ message });
      expect(log).toHaveBeenCalledWith(expect.stringContaining(`[code: ${code}]`));
      expect(log).not.toHaveBeenCalledWith(expect.stringContaining(name));
    } finally {
      log.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('apolloClient RetryLink does not retry mutation operations', () => {
    expect.hasAssertions();

    const mutationOp = {
      query: {
        definitions: [{ kind: 'OperationDefinition', operation: 'mutation' }],
      },
    };
    const mutationWithFragmentOp = {
      query: {
        definitions: [
          { kind: 'FragmentDefinition', operation: undefined },
          { kind: 'OperationDefinition', operation: 'mutation' },
        ],
      },
    };
    const queryOp = {
      query: {
        definitions: [{ kind: 'OperationDefinition', operation: 'query' }],
      },
    };

    expect(shouldRetryOperation(new Error('Network error'), mutationOp)).toBe(false);
    expect(shouldRetryOperation(new Error('Network error'), mutationWithFragmentOp)).toBe(false);
    expect(shouldRetryOperation(new Error('Network error'), queryOp)).toBe(true);
    expect(shouldRetryOperation(null, queryOp)).toBe(false);

    // Timeout and abort error checks
    expect(shouldRetryOperation(new Error('operation timed out after 15000ms'), queryOp)).toBe(false);
    expect(shouldRetryOperation({ name: 'TimeoutError' }, queryOp)).toBe(false);
    expect(shouldRetryOperation({ name: 'AbortError' }, queryOp)).toBe(false);

    interface ChainedLink {
      left?: ChainedLink;
      right?: ChainedLink;
      retryIf?: (count: number, operation: unknown, error: unknown) => boolean | Promise<boolean>;
    }

    const findRetryLink = (link: ChainedLink | undefined): ChainedLink | undefined => {
      if (!link) return undefined;
      if (typeof link.retryIf === 'function') {
        return link;
      }
      return findRetryLink(link.left) || findRetryLink(link.right);
    };

    const retryLink = findRetryLink(container.apolloClient.link as ChainedLink);
    expect(retryLink).toBeDefined();
    expect(retryLink?.retryIf?.(1, mutationOp, new Error('Network error'))).toBe(false);
    expect(retryLink?.retryIf?.(1, mutationWithFragmentOp, new Error('Network error'))).toBe(false);
    expect(retryLink?.retryIf?.(1, queryOp, new Error('Network error'))).toBe(true);
    expect(retryLink?.retryIf?.(1, queryOp, { name: 'TimeoutError' })).toBe(false);
    expect(retryLink?.retryIf?.(1, queryOp, { name: 'AbortError' })).toBe(false);
  });

  it('includes createTimeoutLink in the Apollo Client link chain', () => {
    interface ChainedLink {
      left?: ChainedLink;
      right?: ChainedLink;
      request?: (operation: unknown, forward: unknown) => unknown;
    }

    const collectLinks = (link: ChainedLink | undefined): ChainedLink[] => {
      if (!link) return [];
      if (link.left || link.right) {
        return [...collectLinks(link.left), ...collectLinks(link.right)];
      }
      return [link];
    };

    const links = collectLinks(container.apolloClient.link as ChainedLink);
    expect(links.length).toBeGreaterThanOrEqual(4);

    let foundTimeoutLink = false;
    for (const link of links) {
      if (typeof link.request === 'function' && link !== container.httpLink) {
        let setContextCalled = false;
        const fakeOp = {
          getContext: () => ({ timeout: 5000 }),
          setContext: (ctx: { fetchOptions?: { signal?: unknown }; __darunOriginalSignal?: unknown }) => {
            if (ctx.fetchOptions?.signal || ctx.__darunOriginalSignal !== undefined) {
              setContextCalled = true;
            }
          },
          operationName: 'ProbeTimeout',
        };
        const fakeForward = () => ({
          subscribe: () => ({ unsubscribe: () => {} }),
        });
        try {
          const obs = link.request(fakeOp, fakeForward) as
            | {
                subscribe?: (observer: unknown) => { unsubscribe: () => void };
              }
            | undefined;
          const sub = obs?.subscribe?.({ next: () => {}, error: () => {}, complete: () => {} });
          if (setContextCalled) {
            foundTimeoutLink = true;
          }
          sub?.unsubscribe?.();
        } catch {
          // ignore potential errors from other link types
        }
      }
    }

    expect(foundTimeoutLink).toBe(true);
  });
});
