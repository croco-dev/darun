import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './route';

const database = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return {
    supabase: createClient('http://localhost:4485', 'fixture-only', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: database },
    }),
  };
});

const read = (id = 'id123') => GET(new Request('https://tier.darun.io/api/app-store?id=' + id));
const appId = '6be7cc23-4828-4e59-912c-99e646af140b';
afterEach(() => {
  vi.unstubAllGlobals();
  database.mockReset();
});

it('returns only a public pair for the same ID and never falls back to a name', async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { productSlugByAppStoreId: 'example' } }))
    .mockResolvedValueOnce(Response.json({ data: { productSlugByAppStoreId: null } }));
  vi.stubGlobal('fetch', api);
  database.mockImplementation(() => Promise.resolve(Response.json([{ id: appId }])));
  const match = await read();
  expect(match.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(await match.json()).toEqual({ appId, slug: 'example' });
  expect(new URL(database.mock.calls[0][0]).searchParams.get('app_store_id')).toBe('eq.id123');
  expect(JSON.parse(api.mock.calls[0][1].body).variables).toEqual({ id: 'id123' });
  expect(await (await read()).json()).toBeNull();
});

it('omits missing and ambiguous apps and rejects invalid IDs before lookup', async () => {
  const api = vi.fn();
  vi.stubGlobal('fetch', api);
  expect((await read('id123x')).status).toBe(400);
  expect(database).not.toHaveBeenCalled();
  database
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([{ id: appId }, { id: 'duplicate' }]));
  expect(await (await read()).json()).toBeNull();
  expect((await read()).status).toBe(503);
  expect(api).not.toHaveBeenCalled();
});

it('discards partial GraphQL data and isolates transport failure', async () => {
  database.mockImplementation(() => Promise.resolve(Response.json([{ id: appId }])));
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ errors: [{ message: 'error' }], data: { productSlugByAppStoreId: 'hidden' } })
      )
      .mockRejectedValueOnce(new Error('offline'))
  );
  for (const response of [await read(), await read()]) {
    expect(response.status).toBe(503);
    expect(await response.json()).toBeNull();
  }
});
