// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPage from './page';

const fixture = vi.hoisted(() => ({ tier: 1 as number | null, updateTier: vi.fn(), addToast: vi.fn() }));
vi.mock('./actions', () => ({ updateTier: fixture.updateTier }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast: fixture.addToast }),
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => {
    const query = {
      select: () => query,
      filter: () => query,
      order: () => query,
      range: () => query,
      overrideTypes: () => ({
        data: [
          {
            id: 'calendar-app',
            name: 'Calendar',
            tiers: fixture.tier === null ? null : { tier: fixture.tier, assigned_at: null },
            memos: null,
          },
        ],
        count: 1,
        error: null,
      }),
    };
    return { from: () => query };
  },
}));
vi.mock('./AppStoreScrapeForm', () => ({ AppStoreScrapeForm: () => null }));
vi.mock('./AdminSearchInput', () => ({ AdminSearchInput: () => null }));
vi.mock('@/components/admin/MemoEditor', () => ({ MemoEditor: () => null }));
vi.mock('@/components/admin/DeleteAppButton', () => ({ DeleteAppButton: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(tier: number | null, searchParams: { filter?: string } = { filter: 'all' }) {
  fixture.tier = tier;
  const page = await AdminPage({ searchParams: Promise.resolve(searchParams) });
  await act(async () => root.render(page));
}

const trigger = () => container.querySelector<HTMLSelectElement>('select')!;
const status = () => container.querySelector('[role="status"]')?.textContent;

function expectTier(tier: number) {
  expect(trigger().value).toBe(String(tier));
  expect(trigger().selectedOptions[0].textContent).toBe(tier === 0 ? '티어 없음' : `${tier}티어`);
}

const reason = () => container.querySelector('textarea');
const submitButton = () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const submit = () => act(async () => reason()!.form!.requestSubmit());

async function pick(tier: number) {
  await act(async () => {
    trigger().value = String(tier);
    trigger().dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function writeReason(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(reason(), value);
    reason()!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function choose(tier: number) {
  await pick(tier);
  if (reason()) {
    expect(submitButton().disabled).toBe(!reason()!.value);
    await writeReason('검색 개선');
    await submit();
  }
}

describe('관리자 티어 선택값', () => {
  it('같은 행의 서버 티어 갱신을 표시하고, 고른 티어를 저장이 끝나기 전부터 보여 준다', async () => {
    await render(1);
    const mountedTrigger = trigger();
    await render(2);
    expect(trigger()).toBe(mountedTrigger);
    expectTier(2);
    expect(trigger().getAttribute('aria-label')).toBe('Calendar 티어');

    const request = Promise.withResolvers<{ status: 'saved' }>();
    fixture.updateTier.mockReturnValueOnce(request.promise);
    await choose(1);
    expect(fixture.updateTier).toHaveBeenCalledExactlyOnceWith(
      'calendar-app',
      1,
      { tier: 2, assigned_at: null },
      '검색 개선'
    );
    expectTier(1);
    expect(trigger().disabled).toBe(true);
    expect(status()).toBe('저장 중…');
    await render(1);
    await act(async () => request.resolve({ status: 'saved' }));
    expectTier(1);
    expect(trigger().disabled).toBe(false);
    expect(status()).toBe('저장됨');
  });

  it('저장 중 도착한 다른 서버 티어를 늦은 성공 응답이 되돌리지 않는다', async () => {
    const request = Promise.withResolvers<{ status: 'saved' }>();
    fixture.updateTier.mockReturnValueOnce(request.promise);
    await render(1);
    await choose(3);
    expectTier(3);
    await render(2);
    expectTier(3);
    expect(trigger().disabled).toBe(true);
    await act(async () => request.resolve({ status: 'saved' }));
    expectTier(2);
    expect(trigger().disabled).toBe(false);
  });

  it('성공 직후의 서버 재검증과 티어 없음도 선택값과 일치한다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(1);
    await choose(3);
    await render(3);
    expectTier(3);
    expect(status()).toBe('저장됨');
    await render(0);
    expectTier(0);
    expect(fixture.updateTier).toHaveBeenCalledExactlyOnceWith(
      'calendar-app',
      3,
      { tier: 1, assigned_at: null },
      '검색 개선'
    );
  });

  it('실패하면 최신 서버 티어와 오류를 유지하고 다시 선택할 수 있다', async () => {
    const request = Promise.withResolvers<{ status: 'saved' }>();
    fixture.updateTier.mockReturnValueOnce(request.promise);
    await render(1);
    await choose(3);
    await render(2);
    await act(async () => request.reject(new Error('fixture-only failure')));
    expectTier(2);
    expect(status()).toBe('');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('저장하지 못했습니다');
    expect(container.textContent).not.toContain('fixture-only failure');
    expect(trigger().disabled).toBe(false);

    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await choose(1);
    await render(1);
    expectTier(1);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.updateTier.mock.calls).toEqual([
      ['calendar-app', 3, { tier: 1, assigned_at: null }, '검색 개선'],
      ['calendar-app', 1, { tier: 2, assigned_at: null }, '검색 개선'],
    ]);
  });

  it('로그인이 만료되면 이유를 알리고 고른 티어의 공개 사유를 그대로 둔다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'denied', message: '로그인이 만료되었습니다.' });
    await render(1);
    await choose(3);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('로그인이 만료되었습니다.');
    expect(container.querySelector('textarea')?.value).toBe('검색 개선');
    expectTier(1);

    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await act(async () => container.querySelector('form')!.requestSubmit());
    expect(fixture.updateTier).toHaveBeenLastCalledWith('calendar-app', 3, { tier: 1, assigned_at: null }, '검색 개선');
    expect(status()).toBe('저장됨');
  });

  it('티어만 바꿔 고르면 쓰던 이유를 그대로 둔다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(1);
    await pick(2);
    await writeReason('검색 개선');
    await pick(3);
    expect(reason()?.value).toBe('검색 개선');
    await pick(1);
    expect(reason()).toBeNull();
    await pick(3);
    expect(reason()?.value).toBe('검색 개선');
    await submit();
    expect(fixture.updateTier).toHaveBeenCalledExactlyOnceWith(
      'calendar-app',
      3,
      { tier: 1, assigned_at: null },
      '검색 개선'
    );
  });

  it('취소하거나 저장한 이유는 다음 변경에 다시 나오지 않는다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(1);
    await pick(2);
    await writeReason('취소할 이유');
    await act(async () => submitButton().nextElementSibling!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await pick(2);
    expect(reason()?.value).toBe('');

    await writeReason('검색 개선');
    await submit();
    await render(2);
    await pick(3);
    expect(reason()?.value).toBe('');
  });

  it('다른 곳에서 먼저 바꿨으면 지금 티어를 알리고, 확인한 뒤 같은 이유로 저장한다', async () => {
    const current = { tier: 2, assigned_at: '2026-12-30T01:02:03.456789' };
    fixture.updateTier.mockResolvedValueOnce({ status: 'stale', current });
    await render(1);
    await choose(3);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('지금은 ‘2티어’입니다');
    expect(reason()?.value).toBe('검색 개선');
    expectTier(2);
    expect(fixture.updateTier).toHaveBeenCalledTimes(1);

    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await submit();
    expect(fixture.updateTier).toHaveBeenLastCalledWith('calendar-app', 3, current, '검색 개선');
    await render(3);
    expectTier(3);
    expect(status()).toBe('저장됨');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('먼저 바뀐 티어를 확인하고 취소해도 그 티어를 기준으로 다시 고른다', async () => {
    const current = { tier: 2, assigned_at: '2026-12-30T01:02:03.456789' };
    fixture.updateTier.mockResolvedValueOnce({ status: 'stale', current });
    await render(1);
    await choose(3);
    await act(async () => submitButton().nextElementSibling!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expectTier(2);
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await choose(1);
    expect(fixture.updateTier).toHaveBeenLastCalledWith('calendar-app', 1, current, '검색 개선');
  });

  it('고르는 동안 서버 티어가 바뀌면 다시 골라도 확인 없이 덮어쓰지 않는다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'stale', current: { tier: 0, assigned_at: null } });
    await render(1);
    await pick(2);
    await writeReason('검색 개선');
    await render(0);
    await pick(3);
    await submit();
    expect(fixture.updateTier).toHaveBeenCalledExactlyOnceWith(
      'calendar-app',
      3,
      { tier: 1, assigned_at: null },
      '검색 개선'
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('지금은 ‘티어 없음’입니다');
  });

  it('일반 목록에서는 저장 성공을 행 안에만 표시하고 알림을 띄우지 않는다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(0);
    await choose(2);
    expect(status()).toBe('저장됨');
    expect(fixture.addToast).not.toHaveBeenCalled();
  });
});

describe('저장하지 않은 티어 변경 이유', () => {
  const unsaved = async () => (await import('@/components/admin/unsaved-memos')).describeUnsavedDrafts();

  it('한 글자라도 쓰면 남은 내용으로 세고, 취소하거나 저장하면 세지 않는다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(1);
    await pick(2);
    expect(await unsaved()).toBe('');
    await writeReason('검');
    expect(await unsaved()).toBe('티어 변경 이유 1개');
    await act(async () => submitButton().nextElementSibling!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(await unsaved()).toBe('');

    await choose(3);
    expect(status()).toBe('저장됨');
    expect(await unsaved()).toBe('');
  });

  it('버리고 이동하기로 하면 고른 티어와 이유를 비운다', async () => {
    const { discardUnsavedDrafts } = await import('@/components/admin/unsaved-memos');
    await render(1);
    await pick(2);
    await writeReason('검색 개선');
    await act(async () => discardUnsavedDrafts());
    expect(reason()).toBeNull();
    expectTier(1);
    await pick(2);
    expect(reason()?.value).toBe('');
  });

  it('저장이 거절된 뒤 버리고 이동하면 누를 수 없는 버튼을 안내하지 않는다', async () => {
    const { discardUnsavedDrafts } = await import('@/components/admin/unsaved-memos');
    const current = { tier: 2, assigned_at: '2026-12-30T01:02:03.456789' };
    fixture.updateTier.mockResolvedValueOnce({ status: 'stale', current });
    await render(1);
    await choose(3);
    await act(async () => discardUnsavedDrafts());
    expect(reason()).toBeNull();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expectTier(2);
  });

  it('걸러 본 목록에서도 쓰던 이유가 그 행의 저장을 막지 않는다', async () => {
    await render(1, { filter: '1' });
    await pick(2);
    await writeReason('검색 개선');
    expect(submitButton().disabled).toBe(false);
  });
});

describe('검토 전 목록', () => {
  afterEach(async () => {
    const { discardUnsavedDrafts } = await import('@/components/admin/unsaved-memos');
    discardUnsavedDrafts();
  });

  it('저장하지 않은 메모가 있는 행은 티어를 바꾸지 못하게 하고 이유를 보여 준다', async () => {
    const { setMemoDirty } = await import('@/components/admin/unsaved-memos');
    await render(null, {});
    expect(trigger().disabled).toBe(false);

    await act(async () => setMemoDirty('calendar-app', true));
    expect(trigger().disabled).toBe(true);
    const reason = document.getElementById(trigger().getAttribute('aria-describedby')!);
    expect(reason?.textContent).toContain('메모를 먼저 저장해 주세요');

    await act(async () => setMemoDirty('calendar-app', false));
    expect(trigger().disabled).toBe(false);
    expect(trigger().getAttribute('aria-describedby')).toBeNull();
  });

  it('행이 목록에서 빠져도 남는 알림으로 저장 결과를 알린다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(null, {});
    await choose(3);
    expect(fixture.addToast).toHaveBeenCalledExactlyOnceWith('‘Calendar’ 앱을 3티어로 정했습니다.', 'success');
  });

  it('검토 전에 고른 사이 다른 곳에서 먼저 정했으면 지금 티어를 알리고 공개 이유를 받는다', async () => {
    const current = { tier: 2, assigned_at: '2026-12-30T01:02:03.456789' };
    fixture.updateTier.mockResolvedValueOnce({ status: 'stale', current });
    await render(null, {});
    await pick(3);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('지금은 ‘2티어’입니다');
    expect(submitButton().disabled).toBe(true);

    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await writeReason('검색 개선');
    await submit();
    expect(fixture.updateTier).toHaveBeenLastCalledWith('calendar-app', 3, current, '검색 개선');
  });

  it('검토 전 앱은 선택할 수 없는 검토 전 값으로 보이고, 티어 없음도 판정으로 저장한다', async () => {
    fixture.updateTier.mockResolvedValueOnce({ status: 'saved' });
    await render(null, {});
    expect(trigger().value).toBe('');
    expect(trigger().selectedOptions[0].textContent).toBe('검토 전');
    expect(trigger().selectedOptions[0].disabled).toBe(true);

    await choose(0);
    // A first review has no previous tier and needs no public change reason.
    expect(fixture.updateTier).toHaveBeenCalledExactlyOnceWith('calendar-app', 0, null, '');
    expect(fixture.addToast).toHaveBeenCalledExactlyOnceWith('‘Calendar’ 앱을 티어 없음으로 정했습니다.', 'success');
  });
});
