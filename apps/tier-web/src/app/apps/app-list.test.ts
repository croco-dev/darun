import { createClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import {
  buildAppsSearchFilters,
  fetchAppsPage,
  fetchTierCounts,
  mapAppListRow,
  normalizeAppsSearchTerm,
} from './app-list';

it.each([
  ['', []],
  [
    'Hi, (b)',
    [
      String.raw`name.imatch."H\\s*i\\s*,",description.ilike."%Hi,%"`,
      String.raw`name.imatch."\\(\\s*b\\s*\\)",description.ilike."%(b)%"`,
    ],
  ],
  ['a"b', [String.raw`name.imatch."a\\s*\"\\s*b",description.ilike."%a\"b%"`]],
  [String.raw`1%_\d`, [String.raw`name.imatch."1\\s*%\\s*_\\s*\\\\\\s*d",description.ilike."%1\\%\\_\\\\d%"`]],
])('serializes every word of %s as its own literal condition', (term, expectedFilters) => {
  expect(buildAppsSearchFilters(term)).toEqual(expectedFilters);
});

it('keeps an app without a tier row apart from an app reviewed as having no tier', () => {
  const app = { id: 'app', name: 'Example', description: null, icon_url: null };
  expect(mapAppListRow({ ...app, tiers: { tier: 1 } }).tier).toBe(1);
  expect(mapAppListRow({ ...app, tiers: { tier: 0 } }).tier).toBe(0);
  expect(mapAppListRow({ ...app, tiers: null }).tier).toBeNull();
});

it('목록 데이터에는 설명 전문 대신 짧은 요약만 담는다', () => {
  const app = { id: 'app', name: 'Example', icon_url: null, tiers: null };
  const { description } = mapAppListRow({ ...app, description: '아주 긴 설명 '.repeat(500) });
  expect(description!.length).toBeLessThan(200);
  expect(description).toMatch(/^아주 긴 설명 아주 긴 설명 .*…$/);
});

function recordingClient(count = 0) {
  const urls: URL[] = [];
  const client = createClient('http://localhost', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async input => {
        urls.push(new URL(input instanceof Request ? input.url : input));
        return Response.json([], { headers: { 'Content-Range': `*/${count}` } });
      },
    },
  });
  return { client, urls };
}

it.each([
  [null, 'assigned_tier:tiers()', 'is.null', null],
  [0, 'assigned_tier:tiers!inner(tier)', null, 'eq.0'],
  [2, 'assigned_tier:tiers!inner(tier)', null, 'eq.2'],
] as const)('requests the app list for tier filter %s', async (tier, embed, rowCondition, tierCondition) => {
  const { client, urls } = recordingClient();
  await fetchAppsPage(client, { tier });
  const [url] = urls;
  expect(url.searchParams.get('select')).toContain(embed);
  expect(url.searchParams.get('assigned_tier')).toBe(rowCondition);
  expect(url.searchParams.get('assigned_tier.tier')).toBe(tierCondition);
});

it('fails the first page of the full list when its count is unavailable', async () => {
  const client = createClient('http://localhost', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (_input, init) =>
        init?.method === 'HEAD' ? new Response(null, { status: 500 }) : Response.json([]),
    },
  });
  await expect(fetchAppsPage(client)).rejects.toThrow('App count unavailable');
});

it('counts only reviewed tiers for the ranking tabs', async () => {
  const { client, urls } = recordingClient(7);
  expect(await fetchTierCounts(client)).toEqual({ 0: 7, 1: 7, 2: 7, 3: 7 });
  expect(urls.map(url => url.searchParams.get('assigned_tier.tier'))).toEqual(['eq.1', 'eq.2', 'eq.3', 'eq.0']);
  expect(urls.every(url => url.searchParams.get('assigned_tier') === null)).toBe(true);
});

it.each(['rows', 'error'] as const)('settles %s even while the count request stalls', async outcome => {
  vi.useFakeTimers();
  const head = Promise.withResolvers<Response>();
  const client = createClient('http://localhost', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (_input, init) => {
        if (init?.method === 'HEAD') {
          init.signal?.addEventListener('abort', () => head.reject(new DOMException('Timed out', 'AbortError')), {
            once: true,
          });
          return head.promise;
        }
        return outcome === 'error'
          ? Response.json({ message: 'Page unavailable' }, { status: 500 })
          : Response.json([{ id: 'next', name: 'Next app', description: null, icon_url: null, tiers: null }]);
      },
    },
  });
  const onPage = vi.fn();
  const onError = vi.fn();
  const load = fetchAppsPage(client, {
    after: { id: 'previous', name: 'Previous app', pending: true },
  }).then(onPage, onError);
  try {
    await vi.advanceTimersByTimeAsync(outcome === 'error' ? 0 : 5000);
    if (outcome === 'error') {
      expect(onError).toHaveBeenCalledWith(new Error('Page unavailable'));
      expect(onPage).not.toHaveBeenCalled();
    } else {
      expect(onPage).toHaveBeenCalledWith({
        apps: [{ id: 'next', name: 'Next app', description: null, iconUrl: null, tier: null }],
        totalCount: null,
        nextCursor: null,
      });
      expect(onError).not.toHaveBeenCalled();
    }
  } finally {
    head.resolve(new Response(null, { headers: { 'Content-Range': '*/2' } }));
    await load;
    vi.useRealTimers();
  }
});

it('continues with the apps waiting for review when the tier relation is read as a list', async () => {
  const waiting = Array.from({ length: 25 }, (_, index) => ({
    id: String(index),
    name: `App ${index}`,
    description: null,
    icon_url: null,
    tiers: [],
  }));
  const client = createClient('https://example.supabase.co', 'test-key', {
    global: {
      fetch: async (input, init) => {
        if (init?.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '*/25' } });
        const url = new URL(input instanceof Request ? input.url : input);
        const readsAssigned = url.searchParams.get('select')?.includes('tiers!inner');
        return Response.json(readsAssigned ? [] : waiting);
      },
    },
  });

  expect((await fetchAppsPage(client)).nextCursor).toEqual({ id: '23', name: 'App 23', pending: true });
});

it('finds composed names from a term typed as separate Hangul letters', () => {
  expect(normalizeAppsSearchTerm(` ${'토스'.normalize('NFD')} `)).toBe('토스');
});
