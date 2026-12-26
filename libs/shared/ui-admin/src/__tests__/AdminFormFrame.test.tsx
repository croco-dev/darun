import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminActions } from '../AdminActions';
import { AdminField } from '../AdminField';
import { AdminInput } from '../AdminInput';
import { UnsavedChangesGuard, useUnsavedChangesGuard, type UnsavedChanges } from '../UnsavedChangesGuard';

const navigate = vi.fn();

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

describe('AdminField optional', () => {
  it('marks only optional fields with a single 선택 label', () => {
    render(
      <>
        <AdminField label="제목" optional>
          <AdminInput />
        </AdminField>
        <AdminField label="이름">
          <AdminInput />
        </AdminField>
      </>
    );

    expect(screen.getByRole('textbox', { name: '제목 선택' }).tagName).toBe('INPUT');
    expect(screen.getByLabelText('이름').tagName).toBe('INPUT');
    expect(screen.getAllByText('선택')).toHaveLength(1);
  });

  it('shows the fixed public path before an address input without moving the label target', () => {
    render(
      <AdminField label="주소">
        <AdminInput leadingText="darun.io/ko/products/" defaultValue="toss" />
      </AdminField>
    );

    expect(screen.getByText('darun.io/ko/products/')).not.toBeNull();
    expect((screen.getByLabelText('주소') as HTMLInputElement).value).toBe('toss');
  });
});

describe('AdminActions', () => {
  it('keeps a submit failure in an alert right above the buttons', () => {
    render(
      <AdminActions sticky error="저장하지 못했습니다.">
        <button type="button">취소</button>
        <button type="submit">저장</button>
      </AdminActions>
    );

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('저장하지 못했습니다.');
    const buttons = screen.getByRole('button', { name: '취소' }).parentElement;
    expect(alert.nextElementSibling).toBe(buttons);
    expect(alert.parentElement?.className).toContain('sticky');
  });

  it('renders no alert without a failure', () => {
    render(
      <AdminActions sticky>
        <button type="button">취소</button>
      </AdminActions>
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });
});

function GuardedPage({ unsaved }: { unsaved: UnsavedChanges }) {
  const guard = useUnsavedChangesGuard(unsaved);
  return (
    <>
      <a
        href="/companies"
        onClick={event => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          navigate('/companies');
        }}
      >
        회사
      </a>
      <a href="/companies" target="_blank" rel="noreferrer">
        새 탭
      </a>
      <a href="https://darun.io/ko">공개 사이트</a>
      {guard}
    </>
  );
}

function click(name: string, init?: MouseEventInit) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  act(() => {
    screen.getByRole('link', { name }).dispatchEvent(event);
  });
  return event;
}

describe('useUnsavedChangesGuard', () => {
  it('does not leave through an admin link until the loss is confirmed', () => {
    render(<GuardedPage unsaved />);

    const event = click('회사');

    expect(event.defaultPrevented).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByText('저장하지 않고 나갈까요?')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '계속 수정' }));
    expect(navigate).not.toHaveBeenCalled();

    click('회사');
    fireEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));
    expect(navigate).toHaveBeenCalledWith('/companies');
  });

  it('asks once when several forms on the page are unsaved', () => {
    render(
      <>
        <GuardedPage unsaved />
        <UnsavedChangesGuard unsaved />
      </>
    );

    click('회사');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reads the change state when the user leaves, so uncontrolled forms are covered', () => {
    let dirty = false;
    render(<GuardedPage unsaved={() => dirty} />);

    click('회사');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('저장하지 않고 나갈까요?')).toBeNull();

    dirty = true;
    click('회사');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('저장하지 않고 나갈까요?')).not.toBeNull();
  });

  it('lets new tabs, modified clicks and other sites through', () => {
    render(<GuardedPage unsaved />);

    expect(click('새 탭').defaultPrevented).toBe(false);
    expect(click('공개 사이트').defaultPrevented).toBe(false);
    click('회사', { metaKey: true });
    expect(navigate).toHaveBeenCalledWith('/companies');
    expect(screen.queryByText('저장하지 않고 나갈까요?')).toBeNull();
  });

  it('asks the browser to confirm a reload or tab close only while changes are unsaved', () => {
    const { rerender } = render(<GuardedPage unsaved />);
    const unsavedClose = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unsavedClose);
    expect(unsavedClose.defaultPrevented).toBe(true);

    rerender(<GuardedPage unsaved={false} />);
    const savedClose = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(savedClose);
    expect(savedClose.defaultPrevented).toBe(false);
  });

  it('stops asking as soon as the saved state is on screen', () => {
    const asked: boolean[] = [];
    function SavedPage({ unsaved }: { unsaved: boolean }) {
      const guard = useUnsavedChangesGuard(unsaved);
      useLayoutEffect(() => {
        const close = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(close);
        asked.push(close.defaultPrevented);
      }, [unsaved]);
      return guard;
    }
    const { rerender } = render(<SavedPage unsaved />);
    rerender(<SavedPage unsaved={false} />);

    expect(asked.at(-1)).toBe(false);
  });
});

describe('AdminActions note', () => {
  it('puts the note on its own line above the buttons so a narrow row keeps the buttons together', () => {
    render(
      <AdminActions sticky note="입력할 항목: 제목">
        <button type="button">취소</button>
        <button type="button">추가</button>
      </AdminActions>
    );

    const note = screen.getByText('입력할 항목: 제목');
    const buttons = screen.getByRole('button', { name: '추가' }).parentElement;
    expect(buttons?.contains(note)).toBe(false);
    expect(note.compareDocumentPosition(buttons!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('AdminInput leadingText', () => {
  it('lets the field drop below a long fixed path instead of squeezing it', () => {
    render(<AdminInput aria-label="주소" leadingText="darun.io/ko/products/" />);

    const input = screen.getByRole('textbox', { name: '주소' });
    expect(input.className).toContain('min-w-48');
    expect(input.parentElement?.className).toContain('flex-wrap');
  });
});
