// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { countUnsavedMemos, setMemoDirty } from './unsaved-memos';
import { UnsavedMemoGuard } from './UnsavedMemoGuard';

afterEach(() => vi.unstubAllGlobals());

it('본문으로 건너뛰는 링크는 저장하지 않은 메모를 묻거나 버리지 않는다', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <a href="#main-content">본문으로 건너뛰기</a>
        <a href="/apps">전체 앱</a>
        <UnsavedMemoGuard />
      </>
    )
  );
  setMemoDirty('app', true);
  const [skip, apps] = container.querySelectorAll('a');
  const click = () => new MouseEvent('click', { bubbles: true, cancelable: true });

  skip.dispatchEvent(click());
  expect(confirm).not.toHaveBeenCalled();
  expect(countUnsavedMemos()).toBe(1);

  apps.dispatchEvent(click());
  expect(confirm).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  container.remove();
});
