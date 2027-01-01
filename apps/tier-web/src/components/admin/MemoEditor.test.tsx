import type { UpdateAppMemoResult } from '@/app/admin/actions';
// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoEditor } from './MemoEditor';

const { updateAppMemo, addToast } = vi.hoisted(() => ({
  updateAppMemo: vi.fn(),
  addToast: vi.fn(),
}));
vi.mock('@/app/admin/actions', () => ({ updateAppMemo }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast }),
}));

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

/** Each content stands for one saved memo, so the same content always carries the same update time. */
const memoOf = (content: string) => (content ? { content, updated_at: `time of ${content}` } : null);

async function render(content: string) {
  await act(async () => root.render(<MemoEditor appId="memo-app" appName="Memo app" memo={memoOf(content)} />));
}

async function edit(value: string) {
  await act(async () => {
    const input = container.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const input = () => container.querySelector('textarea')!;
const save = () => container.querySelector('button')!;

describe('메모의 서버 기준값과 초안', () => {
  it('미편집 상태의 새 서버 메모를 표시하고 이전 내용을 저장하지 않는다', async () => {
    await render('Old server memo');
    await render('New server memo');

    expect(input().value).toBe('New server memo');
    expect(save().disabled).toBe(true);
    await act(async () => save().click());
    expect(updateAppMemo).not.toHaveBeenCalled();
  });

  it('편집 중 서버 변경은 초안을 보존하고 알리며 자동 저장하지 않는다', async () => {
    await render('Original memo');
    const statusRegion = container.querySelector('[role="status"]');
    expect(statusRegion).not.toBeNull();
    expect(statusRegion?.textContent).toBe('');
    await edit('My unfinished draft');
    await render('Other editor memo');

    expect(input().value).toBe('My unfinished draft');
    expect(container.querySelector('[role="status"]')).toBe(statusRegion);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('변경');
    expect(save().disabled).toBe(false);
    expect(updateAppMemo).not.toHaveBeenCalled();

    await edit('Other editor memo');
    expect(save().disabled).toBe(true);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('');
    await edit('New draft after accepting the server memo');
    expect(container.querySelector('[role="status"]')?.textContent).toBe('');
    await edit('Other editor memo');
    await render('Third server memo');
    expect(input().value).toBe('Third server memo');
  });

  it.each([
    { draft: '  Trimmed memo\n ', saved: 'Trimmed memo' },
    { draft: ' \n ', saved: '' },
  ])('성공 응답으로 표시와 기준을 맞추고 오래된 props로 되돌리지 않는다: $saved', async ({ draft, saved }) => {
    updateAppMemo.mockResolvedValueOnce({ status: 'saved', memo: memoOf(saved) });
    await render('Original memo');
    await edit(draft);
    await act(async () => save().click());

    expect(updateAppMemo).toHaveBeenCalledExactlyOnceWith('memo-app', draft, memoOf('Original memo'));
    expect(input().value).toBe(saved);
    expect(save().disabled).toBe(true);
    await render('Original memo');
    expect(input().value).toBe(saved);
    await render(saved);
    expect(input().value).toBe(saved);
    expect(save().disabled).toBe(true);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('');
    expect(addToast).toHaveBeenCalledExactlyOnceWith(
      saved ? '메모를 저장했습니다.' : '메모를 비워 삭제했습니다.',
      'success'
    );
  });

  it('저장 중 재조회가 와도 중복 입력을 막고 성공한 값으로 기준을 확정한다', async () => {
    const request = Promise.withResolvers<UpdateAppMemoResult>();
    updateAppMemo.mockReturnValueOnce(request.promise);
    await render('Original memo');
    await edit('  My saved memo  ');
    await act(async () => save().click());
    await render('My saved memo');

    expect(input().disabled).toBe(true);
    expect(save().disabled).toBe(true);
    await act(async () => request.resolve({ status: 'saved', memo: memoOf('My saved memo') }));
    expect(input().value).toBe('My saved memo');
    expect(input().disabled).toBe(false);
    expect(save().disabled).toBe(true);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('저장 실패는 초안과 변경 경고를 보존하고 같은 내용으로 재시도한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    updateAppMemo
      .mockRejectedValueOnce(new Error('Fixture save failure'))
      .mockResolvedValueOnce({ status: 'saved', memo: memoOf('My draft') });
    await render('Original memo');
    await edit('My draft');
    await render('Other editor memo');
    await act(async () => save().click());

    expect(input().value).toBe('My draft');
    expect(save().disabled).toBe(false);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(addToast).toHaveBeenCalledWith(expect.stringContaining('저장하지 못했습니다'), 'error');
    await act(async () => save().click());
    expect(updateAppMemo.mock.calls).toEqual([
      ['memo-app', 'My draft', memoOf('Other editor memo')],
      ['memo-app', 'My draft', memoOf('Other editor memo')],
    ]);
    expect(input().value).toBe('My draft');
    expect(save().disabled).toBe(true);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('');
  });
});

describe('다른 관리자가 먼저 고친 메모', () => {
  const statusText = () => container.querySelector('[role="status"]')?.textContent;

  it.each([
    { draft: 'My draft', first: 'Original memo' },
    { draft: '', first: 'Original memo' },
    { draft: 'My draft', first: '' },
  ])(
    '저장하지 않고 내 입력과 최신 메모를 함께 보인 뒤, 다시 저장하면 그 메모를 기준으로 보낸다: $first → $draft',
    async ({ draft, first }) => {
      updateAppMemo.mockResolvedValueOnce({ status: 'conflict', current: memoOf('Other editor memo') });
      await render(first);
      await edit(draft);
      await act(async () => save().click());

      expect(updateAppMemo).toHaveBeenLastCalledWith('memo-app', draft, memoOf(first));
      expect(input().value).toBe(draft);
      expect(statusText()).toContain('Other editor memo');
      expect(addToast).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('저장하지 않았습니다'), 'error');
      expect(save().disabled).toBe(false);

      updateAppMemo.mockResolvedValueOnce({ status: 'saved', memo: memoOf(draft) });
      await act(async () => save().click());
      expect(updateAppMemo).toHaveBeenLastCalledWith('memo-app', draft, memoOf('Other editor memo'));
      expect(statusText()).toBe('');
      expect(save().disabled).toBe(true);
    }
  );

  it('고치던 메모를 다른 관리자가 비웠으면 그렇게 알리고, 다시 저장하면 새로 쓴다', async () => {
    updateAppMemo.mockResolvedValueOnce({ status: 'conflict', current: null });
    await render('Original memo');
    await edit('My draft');
    await act(async () => save().click());
    expect(statusText()).toContain('비웠습니다');
    expect(input().value).toBe('My draft');

    updateAppMemo.mockResolvedValueOnce({ status: 'saved', memo: memoOf('My draft') });
    await act(async () => save().click());
    expect(updateAppMemo).toHaveBeenLastCalledWith('memo-app', 'My draft', null);
  });

  it('편집 중 새로 받은 메모도 내용을 함께 보여 준다', async () => {
    await render('Original memo');
    await edit('My draft');
    await render('Other editor memo');
    expect(statusText()).toContain('Other editor memo');
  });

  it('내가 저장한 메모가 늦게 다시 전달돼도 다른 곳의 변경으로 알리지 않는다', async () => {
    updateAppMemo.mockResolvedValueOnce({ status: 'saved', memo: memoOf('My memo') });
    await render('Original memo');
    await edit('My memo');
    await act(async () => save().click());
    await edit('My next draft');
    await render('My memo');
    expect(statusText()).toBe('');
    expect(input().value).toBe('My next draft');
  });
});

describe('저장하지 않은 메모 보호', () => {
  it('로그인이 만료돼 저장하지 못하면 이유를 알리고 초안을 남긴다', async () => {
    updateAppMemo.mockResolvedValueOnce({ status: 'denied', message: '로그인이 만료되었습니다.' });
    await render('Original memo');
    await edit('My draft');
    await act(async () => save().click());

    expect(input().value).toBe('My draft');
    expect(save().disabled).toBe(false);
    expect(addToast).toHaveBeenCalledExactlyOnceWith('로그인이 만료되었습니다.', 'error');
  });

  it('편집 중인 행을 저장하지 않은 메모로 세고 저장하면 해제한다', async () => {
    const { countUnsavedMemos } = await import('./unsaved-memos');
    updateAppMemo.mockResolvedValue({ status: 'saved', memo: memoOf('Edited memo') });
    await render('Original memo');
    await edit('Edited memo');
    expect(countUnsavedMemos()).toBe(1);
    expect(container.textContent).toContain('저장하지 않음');

    await act(async () => save().click());
    expect(countUnsavedMemos()).toBe(0);
  });

  it('메모 버리기는 초안을 저장된 내용으로 되돌리고 행을 해제한다', async () => {
    const { countUnsavedMemos, discardUnsavedDrafts } = await import('./unsaved-memos');
    await render('Original memo');
    await edit('Draft memo');
    await act(async () => discardUnsavedDrafts());
    expect(input().value).toBe('Original memo');
    expect(countUnsavedMemos()).toBe(0);
  });
});
