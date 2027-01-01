import { getAdminAccess } from '@/utils/admin';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateAppMemo } from './actions';
import AdminPage from './page';

const fixture = vi.hoisted(() => ({ client: undefined as unknown, fetch: vi.fn() }));
vi.mock('@/utils/admin', () => ({ getAdminAccess: vi.fn() }));
vi.mock('@/utils/supabase/server', () => ({ createClient: () => fixture.client }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast: vi.fn() }),
}));
vi.mock('@/components/admin/DeleteAppButton', () => ({ DeleteAppButton: () => null }));
vi.mock('./AdminSearchInput', () => ({ AdminSearchInput: () => null }));
vi.mock('./AppStoreScrapeForm', () => ({ AppStoreScrapeForm: () => null }));
vi.mock('./TierSelect', () => ({ TierSelect: () => null }));

describe('app memo action transport', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getAdminAccess).mockResolvedValue({ status: 'admin', admin: { id: 'admin', is_admin: true } });
    fixture.fetch.mockResolvedValue(new Response(null, { status: 204 }));
    fixture.client = createSupabaseClient('http://localhost:4630', 'fixture-only', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fixture.fetch },
    });
  });

  const original = { content: 'Original memo', updated_at: '2026-12-30T01:02:03.456789' };
  const saved = { content: 'Updated memo', updated_at: '2026-12-31T00:00:00' };
  const sent = () => {
    const [input, init] = fixture.fetch.mock.calls[0];
    return { query: new URL(input).searchParams, method: init.method, body: init.body && JSON.parse(init.body) };
  };

  it('updates only the memo the editor started from, in one request', async () => {
    fixture.fetch.mockResolvedValue(Response.json([saved]));
    expect(await updateAppMemo('app-463', '  Updated memo  ', original)).toEqual({ status: 'saved', memo: saved });
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
    expect(sent()).toMatchObject({
      method: 'PATCH',
      body: { content: 'Updated memo', updated_at: expect.any(String) },
    });
    expect(sent().query.get('app_id')).toBe('eq.app-463');
    expect(sent().query.get('updated_at')).toBe(`eq.${original.updated_at}`);
    expect(getAdminAccess).toHaveBeenCalledOnce();
    expect(revalidatePath).toHaveBeenCalledWith('/apps/[id]', 'page');
  });

  it('matches a memo that has no update time', async () => {
    fixture.fetch.mockResolvedValue(Response.json([saved]));
    await updateAppMemo('app-463', 'Updated memo', { ...original, updated_at: null });
    expect(sent().query.get('updated_at')).toBe('is.null');
  });

  it('inserts the first memo without replacing one that is already there', async () => {
    fixture.fetch.mockResolvedValue(Response.json([saved], { status: 201 }));
    expect(await updateAppMemo('app-463', 'Updated memo', null)).toEqual({ status: 'saved', memo: saved });
    expect(sent()).toMatchObject({ method: 'POST', body: { app_id: 'app-463', content: 'Updated memo' } });
    expect(new Headers(fixture.fetch.mock.calls[0][1].headers).get('Prefer')).not.toContain('resolution=');
  });

  it('deletes only the memo the editor started from', async () => {
    fixture.fetch.mockResolvedValue(Response.json([original]));
    expect(await updateAppMemo('app-463', ' \n ', original)).toEqual({ status: 'saved', memo: null });
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
    expect(sent().method).toBe('DELETE');
    expect(sent().query.get('app_id')).toBe('eq.app-463');
    expect(sent().query.get('updated_at')).toBe(`eq.${original.updated_at}`);
  });

  const respondWithLatest = (latest: unknown[], write: () => Response) =>
    fixture.fetch.mockImplementation(async (_input, init) =>
      (init?.method ?? 'GET') === 'GET' ? Response.json(latest) : write()
    );
  const nothingMatched = () => Response.json([]);
  const alreadyExists = () => Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
  const other = { content: 'Other editor memo', updated_at: '2026-12-31T05:00:00' };

  it.each([
    ['an edit', 'My memo', original, [other], nothingMatched, other],
    ['an edit of a memo deleted meanwhile', 'My memo', original, [], nothingMatched, null],
    ['a clearing', '', original, [other], nothingMatched, other],
    ['a first memo', 'My memo', null, [other], alreadyExists, other],
    ['a blank first memo', ' ', null, [other], nothingMatched, other],
  ])(
    'returns the latest memo instead of overwriting it with %s',
    async (_label, content, previous, rows, write, current) => {
      respondWithLatest(rows, write);
      expect(await updateAppMemo('app-463', content, previous)).toEqual({ status: 'conflict', current });
      expect(revalidatePath).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['the same memo', 'My memo', [{ ...other, content: 'My memo' }], { ...other, content: 'My memo' }],
    ['an already deleted memo', '', [], null],
  ])('treats %s as saved when it was written before', async (_label, content, rows, memo) => {
    respondWithLatest(rows, nothingMatched);
    expect(await updateAppMemo('app-463', content, original)).toEqual({ status: 'saved', memo });
  });

  it('fails instead of reporting a conflict when the memo is unchanged but cannot be written', async () => {
    respondWithLatest([original], nothingMatched);
    await expect(updateAppMemo('app-463', 'My memo', original)).rejects.toThrow('메모를 저장하지 못했습니다.');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(['Memo', ''])('does not report a successful write when storage fails (%j)', async content => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify({ message: 'fixture write rejected', code: '42501' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      })
    );
    await expect(updateAppMemo('app-463', content, original)).rejects.toThrow('fixture write rejected');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['signed-out', '다시 로그인'],
    ['forbidden', '관리자'],
  ] as const)('explains a %s refusal instead of leaving the page', async (status, expected) => {
    vi.mocked(getAdminAccess).mockResolvedValue({ status });
    expect(await updateAppMemo('app-463', 'Memo', null)).toEqual({
      status: 'denied',
      message: expect.stringContaining(expected),
    });
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('rejects a denied administrator before sending a memo request', async () => {
    vi.mocked(getAdminAccess).mockRejectedValue(new Error('Unauthorized'));
    await expect(updateAppMemo('app-463', 'Memo', null)).rejects.toThrow('Unauthorized');
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    { memos: { content: 'Saved memo', updated_at: null }, expected: 'Saved memo' },
    { memos: [{ content: 'Cached memo', updated_at: null }], expected: 'Cached memo' },
    { memos: null, expected: '' },
  ])('initializes the editor from the supported embed shape: $memos', async ({ memos, expected }) => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify([{ id: 'app-463', name: 'Memo app', tiers: null, memos }]), {
        status: 200,
        headers: { 'content-type': 'application/json', 'content-range': '0-0/1' },
      })
    );
    const markup = renderToStaticMarkup(await AdminPage({ searchParams: Promise.resolve({}) }));
    expect(markup.match(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/)?.[1]).toBe(expected);
  });
});
