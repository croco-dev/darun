// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { updateTier } from './actions';
import AdminPage from './page';

type UpdateTierResult = Awaited<ReturnType<typeof updateTier>>;

const fixture = vi.hoisted(() => ({
  updateTier: vi.fn(),
  tier: null as number | null,
}));
vi.mock('./actions', () => ({ updateTier: fixture.updateTier }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast: vi.fn() }),
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => {
    const query = {
      select: () => query,
      filter: () => query,
      order: () => query,
      range: () => query,
      overrideTypes: () => ({
        data: ['첫 앱', '둘째 앱'].map((name, index) => ({
          id: `app-${index}`,
          name,
          tiers: fixture.tier === null ? null : { tier: fixture.tier, assigned_at: null },
          memos: null,
        })),
        count: 2,
        error: null,
      }),
    };
    return { from: () => query };
  },
}));
vi.mock('./AdminSearchInput', () => ({ AdminSearchInput: () => null }));
vi.mock('@/components/admin/DeleteAppButton', () => ({ DeleteAppButton: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  fixture.tier = null;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function open(searchParams: { filter?: string } = {}) {
  const page = await AdminPage({ searchParams: Promise.resolve(searchParams) });
  await act(async () => root.render(page));
}

const memo = (app: string) => container.querySelector<HTMLTextAreaElement>(`[aria-label="${app} 메모"]`)!;

async function pickTier(app: string, tier: number) {
  await act(async () => {
    const select = container.querySelector<HTMLSelectElement>(`[aria-label="${app} 티어"]`)!;
    select.value = String(tier);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('티어를 저장하는 동안의 메모칸', () => {
  it('저장이 끝나면 목록에서 빠질 앱의 메모칸만 잠그고, 저장하지 못하면 다시 연다', async () => {
    const request = Promise.withResolvers<UpdateTierResult>();
    fixture.updateTier.mockReturnValueOnce(request.promise);
    await open();
    await pickTier('첫 앱', 2);

    expect(memo('첫 앱').disabled).toBe(true);
    expect(memo('둘째 앱').disabled).toBe(false);

    await act(async () => request.resolve({ status: 'denied', message: '권한이 없습니다.' }));
    expect(memo('첫 앱').disabled).toBe(false);
  });

  it('티어를 바꿔도 앱이 남는 전체 목록에서는 잠그지 않는다', async () => {
    const request = Promise.withResolvers<UpdateTierResult>();
    fixture.updateTier.mockReturnValueOnce(request.promise);
    await open({ filter: 'all' });
    await pickTier('첫 앱', 2);
    expect(memo('첫 앱').disabled).toBe(false);
    await act(async () => request.resolve({ status: 'saved' }));
  });
});
