// @vitest-environment jsdom
import { MemoEditor } from '@/components/admin/MemoEditor';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateAppMemoResult } from './actions';
import AdminPage from './page';

const memoUpdatedAt = '2026-12-30T01:02:03.456789';
const { updateAppMemo, addToast } = vi.hoisted(() => ({ updateAppMemo: vi.fn(), addToast: vi.fn() }));

vi.mock('./actions', () => ({ updateAppMemo }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast }),
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => {
    const query = {
      select: () => query,
      regexIMatch: () => query,
      filter: () => query,
      order: () => query,
      range: () => query,
      overrideTypes: () => ({
        data: [
          {
            id: 'first-app',
            name: 'First app',
            tiers: null,
            memos: { content: 'First saved memo', updated_at: memoUpdatedAt },
          },
          {
            id: 'second-app',
            name: 'Second app',
            tiers: null,
            memos: { content: 'Second saved memo', updated_at: memoUpdatedAt },
          },
        ],
        count: 30,
        error: null,
      }),
    };
    return { from: () => query };
  },
}));
vi.mock('./AppStoreScrapeForm', () => ({ AppStoreScrapeForm: () => null }));
vi.mock('./AdminSearchInput', () => ({ AdminSearchInput: () => null }));
vi.mock('./TierSelect', () => ({ TierSelect: () => null }));
vi.mock('@/components/admin/DeleteAppButton', () => ({ DeleteAppButton: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  updateAppMemo.mockImplementation(async (_appId: string, content: string) => ({
    status: 'saved',
    memo: { content: content.trim(), updated_at: '2026-12-31T00:00:00' },
  }));
  window.history.replaceState(null, '', '/admin?query=app&page=2');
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

async function editMemo(input: HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('admin memo save navigation', () => {
  it('runs only the memo action even when composed inside a form', async () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    await act(async () => {
      root.render(
        <form onSubmit={submit}>
          <MemoEditor
            appId="first-app"
            appName="First app"
            memo={{ content: 'Saved memo', updated_at: memoUpdatedAt }}
          />
        </form>
      );
    });
    await editMemo(container.querySelector('textarea')!, 'Changed memo');
    await act(async () => container.querySelector('button')!.click());

    expect(updateAppMemo).toHaveBeenCalledExactlyOnceWith('first-app', 'Changed memo', {
      content: 'Saved memo',
      updated_at: memoUpdatedAt,
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(['success', 'failure'] as const)('keeps every draft and the URL through a delayed %s', async outcome => {
    const request = Promise.withResolvers<UpdateAppMemoResult>();
    updateAppMemo.mockReturnValueOnce(request.promise);
    const submit = vi.fn((event: Event) => event.preventDefault());
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    container.addEventListener('submit', submit);
    const page = await AdminPage({ searchParams: Promise.resolve({ query: 'app', page: '2' }) });
    await act(async () => root.render(page));
    const [first, second] = container.querySelectorAll('textarea');
    const save = container.querySelector<HTMLButtonElement>('tbody tr button')!;
    await editMemo(first, 'First unsaved draft');
    await editMemo(second, 'Second unsaved draft');

    await act(async () => save.click());
    expect(updateAppMemo).toHaveBeenCalledExactlyOnceWith('first-app', 'First unsaved draft', {
      content: 'First saved memo',
      updated_at: memoUpdatedAt,
    });
    expect(submit).not.toHaveBeenCalled();
    expect(save.disabled).toBe(true);
    expect(addToast).not.toHaveBeenCalled();
    expect(first.value).toBe('First unsaved draft');
    expect(second.value).toBe('Second unsaved draft');
    expect(window.location.pathname + window.location.search).toBe('/admin?query=app&page=2');

    await act(async () => {
      if (outcome === 'success')
        request.resolve({ status: 'saved', memo: { content: 'First unsaved draft', updated_at: null } });
      else request.reject(new Error('Fixture save failure'));
    });

    expect(save.disabled).toBe(outcome === 'success');
    expect(first.value).toBe('First unsaved draft');
    expect(second.value).toBe('Second unsaved draft');
    expect(window.location.pathname + window.location.search).toBe('/admin?query=app&page=2');
    expect(submit).not.toHaveBeenCalled();
    expect(addToast).toHaveBeenCalledExactlyOnceWith(
      outcome === 'success'
        ? '메모를 저장했습니다.'
        : '메모를 저장하지 못했습니다. 작성한 내용은 그대로 있으니 다시 저장해 주세요.',
      outcome === 'success' ? 'success' : 'error'
    );
    expect(consoleError).toHaveBeenCalledTimes(outcome === 'failure' ? 1 : 0);
  });
});
