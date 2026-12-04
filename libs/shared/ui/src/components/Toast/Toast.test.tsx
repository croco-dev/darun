import { render, screen, act, fireEvent } from '@testing-library/react';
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
});
