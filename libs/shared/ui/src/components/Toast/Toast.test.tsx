import { render, screen, act, fireEvent, within } from '@testing-library/react';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast';

function TestConsumer({ message, type }: { message: string; type: 'success' | 'error' }) {
  const { addToast } = useToast();

  useEffect(() => {
    addToast(message, type);
  }, [addToast, message, type]);

  return null;
}

describe('ToastProvider', () => {
  it('displays a success toast and removes it', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <TestConsumer message="저장 완료" type="success" />
      </ToastProvider>
    );

    expect(screen.getByRole('status')).toHaveTextContent('저장 완료');

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('displays an error toast as an alert', () => {
    render(
      <ToastProvider>
        <TestConsumer message="오류 발생" type="error" />
      </ToastProvider>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('오류 발생');
  });

  it('replaces a repeated notice instead of stacking copies of it', () => {
    function RepeatConsumer() {
      const { addToast } = useToast();
      return <button onClick={() => addToast('두 개까지 담을 수 있습니다.', 'error')}>담기</button>;
    }

    render(
      <ToastProvider>
        <RepeatConsumer />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText('담기'));
    fireEvent.click(screen.getByText('담기'));

    expect(screen.getAllByText('두 개까지 담을 수 있습니다.')).toHaveLength(1);
  });

  it('keeps the undo of each item when two notices read the same', () => {
    const undo = vi.fn();
    function RemoveConsumer({ item }: { item: string }) {
      const { addToast } = useToast();
      return (
        <button
          onClick={() =>
            addToast('로그인 항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: () => undo(item) } })
          }
        >
          {item}
        </button>
      );
    }

    const { unmount } = render(
      <ToastProvider>
        <RemoveConsumer item="노션" />
        <RemoveConsumer item="슬랙" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText('노션'));
    fireEvent.click(screen.getByText('슬랙'));

    const undoButtons = screen.getAllByRole('button', { name: '되돌리기' });
    expect(undoButtons).toHaveLength(2);
    undoButtons.forEach(button => fireEvent.click(button));
    expect(undo.mock.calls).toEqual([['노션'], ['슬랙']]);
    unmount();
  });

  it('runs a toast action once, closes the toast and keeps it visible longer than a plain toast', () => {
    vi.useFakeTimers();
    const undo = vi.fn();

    function ActionConsumer() {
      const { addToast } = useToast();
      useEffect(() => {
        addToast('항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: undo } });
      }, [addToast]);
      return null;
    }

    render(
      <ToastProvider>
        <ActionConsumer />
      </ToastProvider>
    );

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('항목을 뺐어요.');

    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect(undo).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('keeps an action toast while focus is inside it and closes it after focus leaves', () => {
    vi.useFakeTimers();

    function ActionConsumer() {
      const { addToast } = useToast();
      useEffect(() => {
        addToast('항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: () => {} } });
      }, [addToast]);
      return null;
    }

    render(
      <ToastProvider>
        <button type="button">다음 카드</button>
        <ActionConsumer />
      </ToastProvider>
    );

    const undo = screen.getByRole('button', { name: '되돌리기' });
    act(() => {
      undo.focus();
      vi.advanceTimersByTime(20000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('항목을 뺐어요.');

    act(() => {
      screen.getByRole('button', { name: '다음 카드' }).focus();
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('keeps an action toast while the pointer is over it', () => {
    vi.useFakeTimers();

    function ActionConsumer() {
      const { addToast } = useToast();
      useEffect(() => {
        addToast('항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: () => {} } });
      }, [addToast]);
      return null;
    }

    render(
      <ToastProvider>
        <ActionConsumer />
      </ToastProvider>
    );

    const toast = screen.getByRole('status');
    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(20000);
    });
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('does not bring back an action toast the reader closed when the pointer leaves it', () => {
    vi.useFakeTimers();

    function ActionConsumer() {
      const { addToast } = useToast();
      useEffect(() => {
        addToast('항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: () => {} } });
      }, [addToast]);
      return null;
    }

    render(
      <ToastProvider>
        <ActionConsumer />
      </ToastProvider>
    );

    const toast = screen.getByRole('status');
    fireEvent.mouseEnter(toast);
    fireEvent.click(within(toast).getByRole('button', { name: '알림 닫기' }));
    expect(toast.className).toContain('pointer-events-none');
    fireEvent.mouseLeave(toast);
    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it('lets the pointer hold an action toast that has started to fade on its own', () => {
    vi.useFakeTimers();

    function ActionConsumer() {
      const { addToast } = useToast();
      useEffect(() => {
        addToast('항목을 뺐어요.', 'success', { action: { label: '되돌리기', onClick: () => {} } });
      }, [addToast]);
      return null;
    }

    render(
      <ToastProvider>
        <ActionConsumer />
      </ToastProvider>
    );

    act(() => {
      vi.advanceTimersByTime(7600);
    });
    const toast = screen.getByRole('status');
    expect(toast.className).not.toContain('pointer-events-none');
    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('항목을 뺐어요.');

    vi.useRealTimers();
  });
});
