// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import NewArrivalsPage from './page';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ order: () => ({ limit: () => ({ overrideTypes: query }) }) }) }),
  },
}));

it('긴 설명을 가진 앱의 카드 링크는 이름, 티어, 짧은 요약만 읽힌다', async () => {
  const description = `${'날씨를 알려 드려요.\n'.repeat(300)}맨 끝 문장`;
  query.mockResolvedValue({
    error: null,
    data: [{ id: 'app', name: '날씨', description, icon_url: null, created_at: null, tiers: { tier: 2 } }],
  });
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(await NewArrivalsPage());
  const text = container.querySelector('a[href="/apps/app"]')!.textContent;
  expect(text).toContain('날씨');
  expect(text).toContain('2티어');
  expect(text).toContain('날씨를 알려 드려요. 날씨를 알려 드려요.');
  expect(text.length).toBeLessThan(200);
  expect(text).toMatch(/…$/);
});
