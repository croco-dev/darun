// @vitest-environment jsdom
import { BackToListLink } from '@/components/BackToListLink';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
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
        apps: { name: '달력', icon_url: null },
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
  expect(url.searchParams.get('select')).toBe(
    'id,app_id,apps!inner(name,icon_url),changed_at,previous_tier,next_tier,reason'
  );
  expect(html).toContain('href="/apps/calendar"');
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(text).toContain('오름 2티어 → 에서 1티어');
  expect(html).toContain('검색 개선');
});

it('여러 줄로 쓴 변경 이유는 줄이 나뉘어 보인다', async () => {
  request.mockResolvedValueOnce(
    Response.json([
      {
        id: 'event',
        app_id: 'calendar',
        apps: { name: '달력', icon_url: null },
        previous_tier: 2,
        next_tier: 1,
        changed_at: '2024-12-02T03:00:00Z',
        reason: '검색 개선\n탭 막대 개선',
      },
    ])
  );
  const html = renderToStaticMarkup(await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12' }) }));
  expect(html).toMatch(/<p class="[^"]*whitespace-pre-wrap[^"]*">검색 개선\n탭 막대 개선<\/p>/);
});

it('continues after the last visible row even if earlier rows appear or disappear', async () => {
  const timestamp = '2024-12-05T10:20:30.123456+00:00';
  const events = Array.from({ length: 31 }, (_, index) => ({
    id: '00000000-0000-0000-0000-' + String(31 - index).padStart(12, '0'),
    changed_at: timestamp,
    apps: { name: '달력' },
    app_id: 'calendar',
    previous_tier: 1,
    next_tier: 2,
    reason: '조건 변경',
  }));
  request.mockResolvedValueOnce(Response.json(events));
  const html = renderToStaticMarkup(await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12' }) }));
  const before = timestamp + '_' + events[29].id;
  expect(html).toContain('before=' + encodeURIComponent(before));
  request.mockResolvedValueOnce(Response.json([events[30]]));
  await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12', before }) });
  const query = new URL(request.mock.calls.at(-1)![0]).searchParams;
  expect(query.has('offset')).toBe(false);
  expect(query.get('or')).toBe(`(changed_at.lt.${timestamp},and(changed_at.eq.${timestamp},id.lt.${events[29].id}))`);
});

it('이어 보던 페이지가 비면 그달 전체가 비었다고 하지 않고 이달 첫 페이지로 이끈다', async () => {
  const before = '2024-12-05T10:20:30.123456+00:00_00000000-0000-0000-0000-000000000002';
  request.mockResolvedValueOnce(Response.json([]));
  const html = renderToStaticMarkup(await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12', before }) }));
  expect(html).not.toContain('티어가 바뀐 앱이 없습니다');
  expect(html).toContain('12월의 남은 변경 내역이 없습니다.');
  expect(html).toMatch(/href="\/changes\?month=2024-12"[^>]*>이달 첫 페이지/);
});

it('변경이 없는 달은 그달에 바뀐 앱이 없다고 안내한다', async () => {
  request.mockResolvedValueOnce(Response.json([]));
  const html = renderToStaticMarkup(await ChangesPage({ searchParams: Promise.resolve({ month: '2024-12' }) }));
  expect(html).toContain('12월에 티어가 바뀐 앱이 없습니다.');
  expect(html).not.toContain('이달 첫 페이지');
});

it.each([
  '/changes?month=2024-12',
  '/changes?month=2024-12&before=2024-12-05T10%3A20%3A30.123456%2B00%3A00_00000000-0000-0000-0000-000000000002',
])('%s에서 연 앱 상세의 「앱 목록으로」는 보던 달과 페이지로 돌아간다', async href => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState(null, '', href);
  request.mockResolvedValueOnce(
    Response.json([
      {
        id: 'event',
        app_id: 'calendar',
        apps: { name: '달력', icon_url: null },
        previous_tier: 2,
        next_tier: 1,
        changed_at: '2024-12-01T15:00:00Z',
        reason: '검색 개선',
      },
    ])
  );
  const page = await ChangesPage({
    searchParams: Promise.resolve(Object.fromEntries(new URL(href, 'http://x').searchParams)),
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(page));
    const link = container.querySelector<HTMLAnchorElement>('a[href="/apps/calendar"]')!;
    link.addEventListener('click', event => event.preventDefault());
    await act(async () => link.click());
    await act(async () => root.render(<BackToListLink appId="calendar" />));
    expect(container.querySelector('a')?.getAttribute('href')).toBe(href);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});
