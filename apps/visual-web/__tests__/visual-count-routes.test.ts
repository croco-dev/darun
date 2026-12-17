import { VisualNavAvailabilityDocument, VisualScreenshotFilterAvailabilityDocument } from '@darun/provider-graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { query, cacheOptions, cachedCalls } = vi.hoisted(() => ({
  query: vi.fn(),
  cacheOptions: [] as Array<{ keyParts: readonly string[]; revalidate: number | false | undefined }>,
  cachedCalls: [] as unknown[][],
}));

vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));
vi.mock('next/cache', () => ({
  unstable_cache: <TArgs extends unknown[], TResult>(
    load: (...args: TArgs) => Promise<TResult>,
    keyParts: string[],
    options: { revalidate?: number | false }
  ) => {
    cacheOptions.push({ keyParts, revalidate: options.revalidate });
    return (...args: TArgs) => {
      cachedCalls.push(args);
      return load(...args);
    };
  },
}));

const { GET: getFilterCounts } = await import('../app/api/screenshot-filter-counts/route');
const { GET: getNavAvailability } = await import('../app/api/nav-availability/route');

const WINDOW_START = Date.UTC(2026, 11, 13, 3, 0, 0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(WINDOW_START + 100_000);
  query.mockReset();
  cachedCalls.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('cached count routes', () => {
  it('keep each route in a shared server cache refreshed every ten minutes', () => {
    expect(cacheOptions).toEqual([
      { keyParts: ['visual-screenshot-filter-counts'], revalidate: 600 },
      { keyParts: ['visual-nav-availability'], revalidate: 600 },
    ]);
  });

  it('answers filter counts with a CDN lifetime that ends with the ten-minute window', async () => {
    query.mockResolvedValue({
      data: {
        all: { __typename: 'VisualScreenshotConnection', totalCount: 12 },
        platform_WEB: { __typename: 'VisualScreenshotConnection', totalCount: 0 },
        screenLanguage_ko: { __typename: 'VisualScreenshotConnection', totalCount: 12 },
      },
    });

    const response = await getFilterCounts();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, s-maxage=500, stale-while-revalidate=60');
    expect(await response.json()).toEqual({ counts: { all: 12, platform_WEB: 0, screenLanguage_ko: 12 } });
    expect(query).toHaveBeenCalledWith({
      query: VisualScreenshotFilterAvailabilityDocument,
      fetchPolicy: 'no-cache',
      context: { fetchOptions: { cache: 'no-store' } },
    });
  });

  it('lists the tabs with nothing published', async () => {
    query.mockResolvedValue({
      data: {
        visualFlows: { totalCount: 0 },
        visualScreenshotComparisonIndex: { nodes: [{ id: 'comparison' }] },
        visualGuides: { nodes: [] },
        deleteConfirmation: { nodes: [] },
        permissionRationale: { nodes: [{ id: 'example' }] },
        retryAfterFailure: { nodes: [] },
      },
    });

    const response = await getNavAvailability();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, s-maxage=500, stale-while-revalidate=60');
    expect(await response.json()).toEqual({ emptyTabs: ['/flows', '/guides'] });
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ query: VisualNavAvailabilityDocument }));
  });

  it('hides the writing examples tab only when no intent has an example', async () => {
    query.mockResolvedValue({
      data: {
        visualFlows: { totalCount: 1 },
        visualScreenshotComparisonIndex: { nodes: [{ id: 'comparison' }] },
        visualGuides: { nodes: [{ slug: 'guide' }] },
        deleteConfirmation: { nodes: [] },
        permissionRationale: { nodes: [] },
        retryAfterFailure: { nodes: [] },
      },
    });

    const response = await getNavAvailability();

    expect(await response.json()).toEqual({ emptyTabs: ['/writing-examples'] });
  });

  it('reads under a new cache key once the ten-minute window passes', async () => {
    query.mockResolvedValue({ data: { all: { totalCount: 1 } } });

    await getFilterCounts();
    vi.setSystemTime(WINDOW_START + 599_000);
    const lastSecond = await getFilterCounts();
    vi.setSystemTime(WINDOW_START + 600_000);
    const nextWindow = await getFilterCounts();

    expect(lastSecond.headers.get('Cache-Control')).toBe('public, s-maxage=1, stale-while-revalidate=60');
    expect(nextWindow.headers.get('Cache-Control')).toBe('public, s-maxage=600, stale-while-revalidate=60');
    const window = WINDOW_START / 600_000;
    expect(cachedCalls).toEqual([[window], [window], [window + 1]]);
  });

  it.each([
    ['an API error', () => query.mockRejectedValue(new Error('upstream details'))],
    ['a missing result', () => query.mockResolvedValue({ data: undefined })],
  ])('answers 503 without caching on %s so the browser keeps every filter and tab', async (_case, fail) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fail();
    for (const GET of [getFilterCounts, getNavAvailability]) {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.text()).not.toContain('upstream details');
    }
  });

  it('waits a short while after a failed read before asking the API again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.setSystemTime(WINDOW_START + 200_000);
    query.mockRejectedValue(new Error('upstream down'));
    expect((await getFilterCounts()).status).toBe(503);
    expect(query).toHaveBeenCalledTimes(1);

    vi.setSystemTime(WINDOW_START + 229_000);
    expect((await getFilterCounts()).status).toBe(503);
    expect(query).toHaveBeenCalledTimes(1);

    query.mockResolvedValue({ data: { platform_WEB: { totalCount: 2 } } });
    vi.setSystemTime(WINDOW_START + 231_000);
    expect((await getFilterCounts()).status).toBe(200);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
