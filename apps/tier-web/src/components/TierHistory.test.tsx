import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { TierHistory } from './TierHistory';

const read = vi.hoisted(() => vi.fn());
vi.mock('@darun/utils-router', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase', () => {
  const query = { select: () => query, eq: () => query, order: () => query, limit: () => query, overrideTypes: read };
  return { supabase: { from: () => query } };
});

it('omits the section for an app whose tier never changed', async () => {
  read.mockResolvedValue({ data: [], error: null });
  expect(await TierHistory({ appId: 'airbnb' })).toBeNull();
});

it('shows the direction, the reason and the Korean date of each change', async () => {
  read.mockResolvedValue({
    data: [
      {
        id: '1',
        changed_at: '2026-12-12T15:30:00Z',
        previous_tier: 2,
        next_tier: 3,
        reason: '<b>탭 막대</b>가 이전 모양',
      },
    ],
    error: null,
  });
  const markup = renderToStaticMarkup(await TierHistory({ appId: 'airbnb' }));
  expect(markup).toContain('내림');
  expect(markup).toContain('&lt;b&gt;탭 막대&lt;/b&gt;가 이전 모양');
  expect(markup).toContain('2026. 12. 13.');
});

it('여러 줄로 쓴 변경 이유는 줄이 나뉘어 보인다', async () => {
  read.mockResolvedValue({
    data: [
      {
        id: '1',
        changed_at: '2026-12-12T15:30:00Z',
        previous_tier: 2,
        next_tier: 3,
        reason: '탭 막대가 이전 모양\n설정 화면도 이전 모양',
      },
    ],
    error: null,
  });
  const markup = renderToStaticMarkup(await TierHistory({ appId: 'airbnb' }));
  expect(markup).toMatch(/<p class="[^"]*whitespace-pre-wrap[^"]*">탭 막대가 이전 모양\n설정 화면도 이전 모양<\/p>/);
});

it('says the changes could not be read instead of looking unchanged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  read.mockResolvedValue({ data: null, error: { message: 'secret detail' } });
  const markup = renderToStaticMarkup(await TierHistory({ appId: 'airbnb' }));
  expect(markup).toContain('변경 내역을 불러오지 못했습니다.');
  expect(markup).toContain('다시 시도');
  expect(markup).not.toContain('secret detail');
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
