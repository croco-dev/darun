import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import sitemap from '../app/sitemap';

const fixture = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../app/serverContainer', () => ({
  container: {
    get serverApolloClient() {
      return fixture.client;
    },
  },
}));

type Page = {
  edges: { node: { id: string; slug: string } }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};
type Request = { key: string; first: number; after?: string | null };
let requests: Request[];
let respond: (request: Request) => Page;

const prefixes: Record<string, string> = { visualScreenshots: 'shot', visualFlows: 'flow', visualApps: 'app' };
const operationKeys: Record<string, string> = {
  VisualScreenshotsForSitemap: 'visualScreenshots',
  VisualFlowsForSitemap: 'visualFlows',
  VisualAppsForSitemap: 'visualApps',
};

function edge(id: string) {
  return { node: { id, slug: id } };
}

function catalog(count: number, key: string): string[] {
  return Array.from({ length: count }, (_, index) => `${key}-${index + 1}`);
}

function pageFor(ids: string[], { first, after }: Request): Page {
  const start = after ? Number(after) : 0;
  const end = Math.min(start + first, ids.length);
  return {
    edges: ids.slice(start, end).map(edge),
    pageInfo: { hasNextPage: end < ids.length, endCursor: end > start ? String(end) : null },
  };
}

function expectedUrls(screenshots: number, flows: number, apps: number): string[] {
  return [
    'https://visual.darun.io/',
    ...(flows ? ['https://visual.darun.io/flows'] : []),
    ...(apps ? ['https://visual.darun.io/apps'] : []),
    ...catalog(screenshots, 'shot').map(id => `https://visual.darun.io/screenshots/${id}`),
    ...catalog(flows, 'flow').map(id => `https://visual.darun.io/flows/${id}`),
    ...catalog(apps, 'app').map(id => `https://visual.darun.io/apps/${id}`),
  ];
}

beforeEach(() => {
  requests = [];
  fixture.client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const key = operationKeys[operation.operationName ?? ''];
          const request = { key, ...operation.variables } as Request;
          requests.push(request);
          try {
            // The API rejects first > 48, rather than silently clamping it.
            if (!Number.isInteger(request.first) || request.first < 1 || request.first > 48) {
              throw new Error('pagination/invalid-connection-args');
            }
            observer.next({ data: { [key]: respond(request) } });
            observer.complete();
          } catch (error) {
            observer.error(error);
          }
        })
    ),
  });
});

describe('visual sitemap through Apollo with the API pagination limit', () => {
  it.each([0, 1, 48, 49, 100, 137])('collects every URL from %i records per catalog', async count => {
    respond = request => pageFor(catalog(count, prefixes[request.key]), request);
    expect((await sitemap()).map(entry => entry.url)).toEqual(expectedUrls(count, count, count));
    expect(requests.every(request => request.first <= 48)).toBe(true);
    if (count > 48) {
      expect(requests.filter(request => request.key === 'visualScreenshots').map(request => request.after)).toEqual(
        count > 96 ? [undefined, '48', '96'] : [undefined, '48']
      );
    }
  });

  it('paginates each catalog independently and leaves out the flow list while no flow is published', async () => {
    const counts: Record<string, number> = { visualScreenshots: 125, visualFlows: 0, visualApps: 49 };
    respond = request => pageFor(catalog(counts[request.key], prefixes[request.key]), request);
    expect((await sitemap()).map(entry => entry.url)).toEqual(expectedUrls(125, 0, 49));
  });

  it('keeps one URL per ID when adjacent pages overlap', async () => {
    respond = request =>
      request.after
        ? {
            edges: [edge('shared'), edge('last')],
            pageInfo: { hasNextPage: false, endCursor: 'next' },
          }
        : {
            edges: [edge('first'), edge('shared')],
            pageInfo: { hasNextPage: true, endCursor: 'next' },
          };
    const urls = (await sitemap()).map(entry => entry.url);
    expect(urls.slice(3)).toEqual([
      'https://visual.darun.io/screenshots/first',
      'https://visual.darun.io/screenshots/shared',
      'https://visual.darun.io/screenshots/last',
      'https://visual.darun.io/flows/first',
      'https://visual.darun.io/flows/shared',
      'https://visual.darun.io/flows/last',
      'https://visual.darun.io/apps/first',
      'https://visual.darun.io/apps/shared',
      'https://visual.darun.io/apps/last',
    ]);
  });

  it.each(['unchanged', 'cycle', 'missing', 'empty page'])(
    'rejects a %s continuation cursor instead of caching a partial sitemap',
    async mode => {
      respond = request => ({
        edges: mode === 'empty page' ? [] : [edge(`id-${request.after ?? 'start'}`)],
        pageInfo: {
          hasNextPage: true,
          endCursor:
            mode === 'missing'
              ? null
              : mode === 'cycle' && request.after === 'second'
                ? 'first'
                : request.after
                  ? mode === 'cycle'
                    ? 'second'
                    : 'first'
                  : 'first',
        },
      });
      await expect(sitemap()).rejects.toThrow();
      expect(requests.length).toBeLessThanOrEqual(9);
    }
  );

  it('rejects an API outage and returns detail URLs on the next successful request', async () => {
    respond = () => {
      throw new Error('Fixture API unavailable');
    };
    await expect(sitemap()).rejects.toThrow('Fixture API unavailable');
    respond = request => pageFor(catalog(49, prefixes[request.key]), request);
    expect((await sitemap()).map(entry => entry.url)).toEqual(expectedUrls(49, 49, 49));
  });

  it('rejects a response missing its connection metadata', async () => {
    respond = () => ({ edges: [] }) as unknown as Page;
    await expect(sitemap()).rejects.toThrow();
  });
});
