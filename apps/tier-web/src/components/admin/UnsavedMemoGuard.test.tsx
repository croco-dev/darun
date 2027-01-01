// @vitest-environment jsdom
import '@/instrumentation-client';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countUnsavedMemos, describeUnsavedDrafts, setMemoDirty, setTierReasonDirty } from './unsaved-memos';
import { UnsavedMemoGuard } from './UnsavedMemoGuard';

const confirm = vi.fn<(message: string) => boolean>();
const routerPopState = vi.fn();
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  confirm.mockReset().mockReturnValue(false);
  vi.stubGlobal('confirm', confirm);
  routerPopState.mockReset();
  window.history.pushState({ __NA: true, entry: 'list' }, '', '/admin?filter=all');
  window.history.pushState({ __NA: true, entry: 'second page' }, '', '/admin?filter=all&page=2');
  // The router starts listening after the client instrumentation and before any page component mounts.
  window.addEventListener('popstate', routerPopState);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <a href="#main-content">본문으로 건너뛰기</a>
        <a href="/apps">전체 앱</a>
        <UnsavedMemoGuard />
      </>
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.removeEventListener('popstate', routerPopState);
  vi.unstubAllGlobals();
});

function click(anchor: HTMLAnchorElement) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  // jsdom cannot navigate, so the page itself stops what the guard lets through.
  container.addEventListener('click', bubbled => bubbled.preventDefault(), { once: true });
  const reached = vi.fn();
  container.addEventListener('click', reached, { once: true });
  anchor.dispatchEvent(event);
  return reached.mock.calls.length > 0;
}

it('본문으로 건너뛰는 링크는 저장하지 않은 메모를 묻거나 버리지 않는다', () => {
  setMemoDirty('app', true);
  const [skip, apps] = container.querySelectorAll('a');

  click(skip);
  expect(confirm).not.toHaveBeenCalled();
  expect(countUnsavedMemos()).toBe(1);

  click(apps);
  expect(confirm).toHaveBeenCalledTimes(1);
});

describe('쓰던 티어 변경 이유', () => {
  it('링크를 누르면 무엇이 남았는지 묻고, 취소하면 그대로 둔다', () => {
    setTierReasonDirty('app', true);
    const apps = container.querySelectorAll('a')[1];
    expect(click(apps)).toBe(false);
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      '저장하지 않은 티어 변경 이유 1개가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?'
    );
    expect(describeUnsavedDrafts()).toBe('티어 변경 이유 1개');

    confirm.mockReturnValue(true);
    expect(click(apps)).toBe(true);
    expect(describeUnsavedDrafts()).toBe('');
  });

  it('새로고침하거나 탭을 닫으면 브라우저가 묻게 한다', () => {
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    setTierReasonDirty('app', true);
    expect(leave()).toBe(true);
    setTierReasonDirty('app', false);
    expect(leave()).toBe(false);
  });
});

describe('브라우저 뒤로 가기', () => {
  it('저장하지 않은 내용이 있으면 묻고, 취소하면 지금 화면과 주소에 남는다', async () => {
    setMemoDirty('app', true);
    setTierReasonDirty('app', true);
    window.history.back();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toContain('메모 1개와 티어 변경 이유 1개');
    expect(routerPopState).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?filter=all&page=2');
    expect(window.history.state).toEqual({ __NA: true, entry: 'second page' });
    expect(describeUnsavedDrafts()).toBe('메모 1개와 티어 변경 이유 1개');

    confirm.mockReturnValue(true);
    window.history.back();
    await vi.waitFor(() => expect(routerPopState).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(window.location.search).toBe('?filter=all');
    expect(describeUnsavedDrafts()).toBe('');
  });

  it('남은 내용이 없거나 같은 화면 안의 이동이면 묻지 않는다', async () => {
    window.history.pushState(null, '', '#main-content');
    setTierReasonDirty('app', true);
    window.history.back();
    await vi.waitFor(() => expect(routerPopState).toHaveBeenCalledTimes(1));
    expect(describeUnsavedDrafts()).toBe('티어 변경 이유 1개');

    setTierReasonDirty('app', false);
    window.history.back();
    await vi.waitFor(() => expect(routerPopState).toHaveBeenCalledTimes(2));
    expect(confirm).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?filter=all');
  });
});
