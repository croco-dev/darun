import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addAppStoreApps, deleteApp, updateTier } from './actions';

const fixture = vi.hoisted(() => ({
  client: undefined as unknown,
  fetch: vi.fn(),
}));
vi.mock('@/utils/admin', () => ({
  getAdminAccess: async () => ({ status: 'admin' }),
  requireAdmin: vi.fn(async () => ({ id: 'fixture-admin' })),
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
    fixture.fetch.mockResolvedValue(new Response(null, { status: 204 }));
    await deleteApp('removed-app');
    expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
  });

  it('keeps the cache when deletion fails', async () => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify({ message: 'fixture rejected' }), {
        status: 403,
      })
    );
    await expect(deleteApp('kept-app')).rejects.toThrow();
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
});
