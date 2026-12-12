import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ChangesPage from './page';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', async () => ({
  supabase: (await vi.importActual<typeof import('@supabase/supabase-js')>('@supabase/supabase-js')).createClient(
    'http://localhost:4486',
    'fixture',
    { global: { fetch: request }, auth: { persistSession: false } }
  ),
}));

it('queries the half-open December KST interval and links the public change to the app', async () => {
  request.mockResolvedValueOnce(
    Response.json([
      {
        id: 'event',
        app_id: 'calendar',
        apps: { name: '달력' },
        previous_tier: 2,
        next_tier: 1,
        changed_at: '2024-11-30T15:00:00Z',
        reason: '검색 개선',
      },
    ])
  );
  const html = renderToStaticMarkup(await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12' }) }));
  const url = new URL(request.mock.calls[0][0]);
  expect(url.pathname).toBe('/rest/v1/tier_changes');
  expect(url.searchParams.getAll('changed_at')).toEqual([
    'gte.2024-12-01T00:00:00+09:00',
    'lt.2025-01-01T00:00:00+09:00',
  ]);
  expect(url.searchParams.get('select')).toBe('id,app_id,apps!inner(name),changed_at,previous_tier,next_tier,reason');
  expect(html).toContain('href="/apps/calendar"');
  expect(html).toContain('2티어 → 1티어');
  expect(html).toContain('검색 개선');
});
