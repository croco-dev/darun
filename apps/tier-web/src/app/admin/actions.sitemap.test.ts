import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addAppStoreApps, deleteApp, updateTier } from './actions';

const unreviewed = { tier: null, assignedAt: null, memo: null, updatedAt: null };
const fixture = vi.hoisted(() => ({
  client: undefined as unknown,
  fetch: vi.fn(),
}));
vi.mock('@/utils/admin', () => ({
  getAdminAccess: async () => ({ status: 'admin', admin: { id: 'fixture-admin' } }),
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => fixture.client,
  createAdminClient: () => fixture.client,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe('app writes invalidate the sitemap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.client = createClient('http://localhost:4486', 'fixture-only', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fixture.fetch },
    });
  });

  it.each([true, false])('invalidates after collection only when a new app was added (%s)', async added => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify(added ? [{ id: 'new-app' }] : []), {
        headers: { 'content-type': 'application/json' },
      })
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ results: [{ trackId: 486, trackName: 'Sitemap fixture' }] })))
    );
    try {
      expect((await addAppStoreApps({ ids: ['id486'] })).status).toBe('success');
    } finally {
      vi.unstubAllGlobals();
    }
    if (added) expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
    else expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('invalidates after deletion succeeds', async () => {
    fixture.fetch.mockResolvedValue(Response.json({ status: 'deleted' }));
    await deleteApp('removed-app', unreviewed);
    expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
  });

  it.each([{ status: 'missing' }, { status: 'conflict', current: { ...unreviewed, tier: 0 } }])(
    'does not announce or invalidate an unconfirmed deletion: $status',
    async result => {
      fixture.fetch.mockResolvedValue(Response.json(result));
      expect(await deleteApp('kept-app', unreviewed)).toEqual(result);
      expect(revalidatePath).not.toHaveBeenCalled();
    }
  );

  it('keeps the cache when deletion fails', async () => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify({ message: 'fixture rejected' }), {
        status: 403,
      })
    );
    await expect(deleteApp('kept-app', unreviewed)).rejects.toThrow();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('invalidates the sitemap after assigning a new tier', async () => {
    fixture.fetch.mockResolvedValue(new Response(null, { status: 204 }));

    await updateTier('changed-app', 2, null, '');

    expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
  });

  it('keeps the sitemap cache when the tier assignment fails', async () => {
    fixture.fetch.mockResolvedValue(new Response(JSON.stringify({ message: 'fixture rejected' }), { status: 403 }));

    await expect(updateTier('unchanged-app', 2, null, '')).rejects.toThrow('티어를 저장하지 못했습니다.');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reports the tier another admin saved first instead of a generic failure, without refreshing the list', async () => {
    const current = { tier: 2, assigned_at: '2026-12-30T01:02:03.456789' };
    fixture.fetch.mockImplementation(async (input: string) =>
      new URL(input).pathname.endsWith('/rpc/assign_app_tier')
        ? Response.json({ code: 'P0001', message: 'Stale tier', details: null, hint: null }, { status: 400 })
        : Response.json([current])
    );

    expect(await updateTier('changed-app', 3, { tier: 1, assigned_at: null }, '검색 개선')).toEqual({
      status: 'stale',
      current,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('keeps a generic failure when the tier saved first cannot be read', async () => {
    fixture.fetch.mockImplementation(async (input: string) =>
      new URL(input).pathname.endsWith('/rpc/assign_app_tier')
        ? Response.json({ code: 'P0001', message: 'Stale tier', details: null, hint: null }, { status: 400 })
        : Response.json({ message: 'private failure' }, { status: 503 })
    );

    await expect(updateTier('changed-app', 3, { tier: 1, assigned_at: null }, '검색 개선')).rejects.toThrow(
      '티어를 저장하지 못했습니다.'
    );
  });
});
