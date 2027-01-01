// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteAppButton } from './DeleteAppButton';

const { deleteApp, addToast } = vi.hoisted(() => ({ deleteApp: vi.fn(), addToast: vi.fn() }));
vi.mock('@/app/admin/actions', () => ({ deleteApp }));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  useToast: () => ({ addToast }),
}));

const snapshot = { tier: 2, assignedAt: '2026-12-01T11:22:33.456789', memo: '기존 메모', updatedAt: null };
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  // jsdom lacks the modal dialog API; the stub keeps the component's open/close effects observable.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    },
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<DeleteAppButton appId="calendar-app" appName="Calendar" snapshot={snapshot} />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const dialog = () => container.querySelector('dialog')!;
const button = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent === label)!;

async function open() {
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Calendar 삭제"]')!.click());
}

describe('앱 삭제 확인', () => {
  it('삭제될 앱 이름을 보여 주고 취소에 첫 포커스를 둔다', async () => {
    await open();
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain('‘Calendar’ 앱을 삭제할까요?');
    expect(dialog().textContent).toContain('되돌릴 수 없습니다');
    expect(dialog().textContent).toContain('2티어');
    expect(dialog().textContent).toContain('기존 메모');
    expect(document.activeElement?.textContent).toBe('취소');

    await act(async () => button('취소').click());
    expect(dialog().open).toBe(false);
    expect(deleteApp).not.toHaveBeenCalled();
  });

  it('삭제 중에는 Escape로 닫히지 않고, 실패하면 대화상자 안에 오류를 남긴다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const request = Promise.withResolvers<void>();
    deleteApp.mockReturnValueOnce(request.promise);
    await open();
    await act(async () => button('삭제').click());
    expect(button('삭제 중…').disabled).toBe(true);

    await act(async () => {
      dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    expect(dialog().open).toBe(true);

    await act(async () => request.reject(new Error('private failure')));
    expect(dialog().open).toBe(true);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('앱을 삭제하지 못했습니다.');
    expect(dialog().textContent).not.toContain('private failure');
    expect(addToast).not.toHaveBeenCalled();
  });

  it('로그인이 만료되면 대화상자 안에 이유를 남긴다', async () => {
    deleteApp.mockResolvedValueOnce({ status: 'denied', message: '로그인이 만료되었습니다.' });
    await open();
    await act(async () => button('삭제').click());
    expect(dialog().open).toBe(true);
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('로그인이 만료되었습니다.');
    expect(addToast).not.toHaveBeenCalled();
  });

  it('확인 중 목록이 바뀌어도 처음 본 값으로 요청하고 충돌하면 최신 값으로 다시 확인받는다', async () => {
    const current = { ...snapshot, tier: 0, memo: '새 메모' };
    deleteApp.mockResolvedValueOnce({ status: 'conflict', current }).mockResolvedValueOnce({ status: 'deleted' });
    await open();
    await act(async () => root.render(<DeleteAppButton appId="calendar-app" appName="Calendar" snapshot={current} />));
    await act(async () => button('삭제').click());
    expect(deleteApp).toHaveBeenCalledExactlyOnceWith('calendar-app', snapshot);
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain('티어 없음');
    expect(dialog().textContent).toContain('새 메모');
    expect(addToast).not.toHaveBeenCalled();
    await act(async () => button('변경된 앱 삭제').click());
    expect(deleteApp).toHaveBeenLastCalledWith('calendar-app', current);
    expect(dialog().open).toBe(false);
  });

  it('다른 곳에서 삭제한 앱은 성공을 알리거나 다시 삭제하지 않는다', async () => {
    deleteApp.mockResolvedValueOnce({ status: 'missing' });
    await open();
    await act(async () => button('삭제').click());
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('이미 삭제');
    expect(button('삭제')).toBeUndefined();
    expect(addToast).not.toHaveBeenCalled();
    await act(async () => button('닫기').click());
    expect(dialog().open).toBe(false);
  });

  it('삭제에 성공하면 대화상자를 닫고 앱 이름으로 알린다', async () => {
    deleteApp.mockResolvedValueOnce({ status: 'deleted' });
    await open();
    await act(async () => button('삭제').click());
    expect(deleteApp).toHaveBeenCalledExactlyOnceWith('calendar-app', snapshot);
    expect(dialog().open).toBe(false);
    expect(addToast).toHaveBeenCalledExactlyOnceWith('‘Calendar’ 앱을 삭제했습니다.', 'success');
  });
});
