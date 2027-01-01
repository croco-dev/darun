import { discardUnsavedDrafts, setMemoDirty, setTierReasonDirty } from '@/components/admin/unsaved-memos';
// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAdminPageState } from './admin-page-state';
import { AdminSearchInput } from './AdminSearchInput';

const navigation = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));
const router = { replace: navigation.replace };
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useSearchParams: () => navigation.params,
  useRouter: () => router,
}));

let container: HTMLDivElement;
let root: Root;
const input = () => container.querySelector('input')!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  navigation.replace.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function navigate(search: string) {
  navigation.params = new URLSearchParams(search);
  const pageState = normalizeAdminPageState(Object.fromEntries(navigation.params));
  await act(async () => root.render(<AdminSearchInput pageState={pageState} />));
}

async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const debounce = () => act(async () => vi.advanceTimersByTime(300));

describe('관리자 검색어와 URL 복원', () => {
  it('뒤로·앞으로 복원한 검색어를 유지하고 URL을 다시 제출하지 않는다', async () => {
    await navigate('query=alpha');
    const mountedInput = input();
    await navigate('query=alpha&page=2');
    await type('beta');
    await debounce();
    expect(navigation.replace.mock.calls).toEqual([['/admin?query=beta']]);
    await navigate('query=beta');
    await navigate('query=alpha');
    expect(input().value).toBe('alpha');
    await navigate('query=beta');
    expect(input()).toBe(mountedInput);
    expect(input().value).toBe('beta');
    await debounce();
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('자신이 제출한 URL이 늦게 도착해도 새로 편집 중인 입력을 보존한다', async () => {
    await navigate('query=alpha&page=2');
    await type('beta');
    await debounce();
    await type('gamma');
    await act(async () => vi.advanceTimersByTime(100));
    await navigate('query=beta');
    expect(input().value).toBe('gamma');
    await debounce();
    expect(navigation.replace.mock.calls).toEqual([['/admin?query=beta'], ['/admin?query=gamma']]);
    await navigate('query=gamma');
    expect(input().value).toBe('gamma');
    await debounce();
    expect(navigation.replace).toHaveBeenCalledTimes(2);
  });

  it('다른 URL로 복원하면 편집 중인 입력과 아직 제출하지 않은 검색을 취소한다', async () => {
    await navigate('query=alpha&page=2');
    await type('unsubmitted');
    await navigate('query=delta&page=3');
    expect(input().value).toBe('delta');
    await debounce();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('검색어를 비우면 query와 page를 제거하고 다른 조건을 보존한다', async () => {
    await navigate('query=alpha&page=2&view=compact');
    await type('   ');
    await debounce();
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/admin?view=compact');
    await navigate('view=compact');
    await debounce();
    expect(input().value.trim()).toBe('');
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('저장하지 않은 메모가 있으면 검색을 멈추고, 메모를 버리면 그때 검색한다', async () => {
    await navigate('query=alpha');
    await act(async () => setMemoDirty('app-1', true));
    await type('beta');
    await debounce();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(container.textContent).toContain('저장하지 않은 메모 1개');

    await act(async () => container.querySelector('button')!.click());
    await debounce();
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/admin?query=beta');
    discardUnsavedDrafts();
  });

  it('쓰던 티어 변경 이유가 있으면 검색을 멈추고, 이유가 없어지면 그때 검색한다', async () => {
    await navigate('query=alpha');
    await act(async () => setTierReasonDirty('app-1', true));
    await type('beta');
    await debounce();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('저장하지 않은 티어 변경 이유 1개');

    await act(async () => setTierReasonDirty('app-1', false));
    await debounce();
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/admin?query=beta');
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it.each(['입력한 뒤', '입력하기 전'] as const)(
    '검색어를 %s 티어 상태를 누르면 그 상태가 열린 다음 검색한다',
    async order => {
      const link = document.createElement('a');
      link.href = '/admin?filter=all';
      // Next cancels the browser's own navigation and keeps the old address until the new page arrives.
      link.addEventListener('click', event => event.preventDefault());
      document.body.append(link);
      await navigate('');
      if (order === '입력한 뒤') await type('beta');
      await act(async () => link.click());
      link.remove();
      if (order === '입력하기 전') await type('beta');
      await act(async () => vi.advanceTimersByTime(1000));
      expect(navigation.replace).not.toHaveBeenCalled();

      window.history.pushState(null, '', '/admin?filter=all');
      await navigate('filter=all');
      await debounce();
      expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/admin?filter=all&query=beta');
      window.history.replaceState(null, '', '/');
    }
  );

  it('누른 이동이 같은 주소를 새로 여는 것으로 바뀌어도 그 뒤에 쓴 검색어로 검색한다', async () => {
    const link = document.createElement('a');
    link.href = '/admin?filter=all';
    link.addEventListener('click', event => event.preventDefault());
    document.body.append(link);
    await navigate('sort=recent');
    await act(async () => link.click());
    link.remove();

    await navigate('sort=recent');
    await type('beta');
    await debounce();
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith('/admin?sort=recent&query=beta');
  });
});
