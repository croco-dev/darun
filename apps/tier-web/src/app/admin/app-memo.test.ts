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

  it('saves trimmed content with the app identity as conflict target in one request', async () => {
    expect(await updateAppMemo('app-463', '  Updated memo  ')).toEqual({ status: 'saved', content: 'Updated memo' });
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
    const [input, init] = fixture.fetch.mock.calls[0];
    expect(new URL(input).searchParams.get('on_conflict')).toBe('app_id');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Prefer')).toContain('resolution=merge-duplicates');
    expect(JSON.parse(init.body)).toEqual({
      app_id: 'app-463',
      content: 'Updated memo',
      updated_at: expect.any(String),
    });
    expect(getAdminAccess).toHaveBeenCalledOnce();
    expect(revalidatePath).toHaveBeenCalledWith('/apps/[id]', 'page');
  });

  it('deletes by app identity without first reading a memo row', async () => {
    expect(await updateAppMemo('app-463', ' \n ')).toEqual({ status: 'saved', content: '' });
    expect(fixture.fetch).toHaveBeenCalledTimes(1);
    const [input, init] = fixture.fetch.mock.calls[0];
    expect(init.method).toBe('DELETE');
    expect(new URL(input).searchParams.get('app_id')).toBe('eq.app-463');
  });

  it.each(['Memo', ''])('does not report a successful write when storage fails (%j)', async content => {
    fixture.fetch.mockResolvedValue(
      new Response(JSON.stringify({ message: 'fixture write rejected', code: '42501' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      })
    );
    await expect(updateAppMemo('app-463', content)).rejects.toThrow('fixture write rejected');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ['signed-out', '다시 로그인'],
    ['forbidden', '관리자'],
  ] as const)('explains a %s refusal instead of leaving the page', async (status, expected) => {
    vi.mocked(getAdminAccess).mockResolvedValue({ status });
    expect(await updateAppMemo('app-463', 'Memo')).toEqual({
      status: 'denied',
      message: expect.stringContaining(expected),
    });
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('rejects a denied administrator before sending a memo request', async () => {
    vi.mocked(getAdminAccess).mockRejectedValue(new Error('Unauthorized'));
    await expect(updateAppMemo('app-463', 'Memo')).rejects.toThrow('Unauthorized');
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    { memos: { content: 'Saved memo' }, expected: 'Saved memo' },
    { memos: [{ content: 'Cached memo' }], expected: 'Cached memo' },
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
