// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddAppStoreAppsResult, updateTier } from './actions';
import AdminPage from './page';

type UpdateTierResult = Awaited<ReturnType<typeof updateTier>>;

const fixture = vi.hoisted(() => ({
  updateTier: vi.fn(),
  previewAppStoreApps: vi.fn(),
  addAppStoreApps: vi.fn(),
  tier: null as number | null,
}));
vi.mock('./actions', () => ({
  updateTier: fixture.updateTier,
  previewAppStoreApps: fixture.previewAppStoreApps,
  addAppStoreApps: fixture.addAppStoreApps,
}));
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

describe('앱을 추가하는 동안의 목록', () => {
  const click = (element: HTMLElement) => act(async () => element.click());
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find(element => element.textContent === label)!;
  const reason = () => container.querySelector<HTMLTextAreaElement>('textarea[maxlength="160"]')!;

  it('추가가 끝나면 목록이 바뀌므로 메모와 변경 이유를 잠그고, 추가하지 못하면 다시 연다', async () => {
    fixture.tier = 1;
    fixture.previewAppStoreApps.mockResolvedValueOnce({
      status: 'results',
      keyword: '앱',
      apps: [{ app_store_id: 'id1', name: '새 앱', description: '', icon_url: '', registered: false }],
    });
    const added = Promise.withResolvers<AddAppStoreAppsResult>();
    fixture.addAppStoreApps.mockReturnValueOnce(added.promise);
    await open({ filter: '1' });
    await pickTier('첫 앱', 2);
    const keyword = container.querySelector<HTMLInputElement>('#app-store-keyword')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(keyword, '앱');
      keyword.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => keyword.form!.requestSubmit());
    await click(container.querySelector<HTMLElement>('#app-store-id1')!);
    expect(reason().disabled).toBe(false);
    await click(button('선택한 1개 추가'));

    expect(memo('첫 앱').disabled).toBe(true);
    expect(memo('둘째 앱').disabled).toBe(true);
    expect(reason().disabled).toBe(true);
    expect(container.textContent).toContain('추가하는 동안에는 아래 목록의 메모와 변경 이유를 쓸 수 없습니다.');

    await act(async () => added.resolve({ status: 'error', message: '앱을 추가하지 못했습니다.' }));
    expect(memo('첫 앱').disabled).toBe(false);
    expect(memo('둘째 앱').disabled).toBe(false);
    expect(reason().disabled).toBe(false);
  });
});
