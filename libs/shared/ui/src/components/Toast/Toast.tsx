'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';

import { useBottomDockLayer } from '../../lib/bottom-dock';
import { AlertCircle, CheckCircle2, X } from '../icons';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** A follow-up such as undo. The toast stays longer so the action can be reached. */
  action?: ToastAction;
}

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error';
  action?: ToastAction;
  exiting?: boolean;
  /** Closed by the reader; it no longer takes the pointer while it fades out. */
  closing?: boolean;
}

interface ToastContextValue {
  toasts: Toast[];
  addToast: (message: string, type: 'success' | 'error', options?: ToastOptions) => void;
  removeToast: (id: string) => void;
}

const TOAST_DURATION_MS = 5000;
const ACTION_TOAST_DURATION_MS = 8000;

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({
  children,
  closeAriaLabel = '알림 닫기',
}: {
  children: React.ReactNode;
  closeAriaLabel?: string;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>[]>>(new Map());
  const closingRef = useRef<Set<string>>(new Set());
  const toastStackRef = useBottomDockLayer<HTMLDivElement>('toasts');

  const removeToast = useCallback((id: string) => {
    closingRef.current.add(id);
    const timers = toastTimersRef.current.get(id);
    if (timers) {
      timers.forEach(clearTimeout);
      toastTimersRef.current.delete(id);
    }
    setToasts(prev => prev.map(t => (t.id === id ? { ...t, exiting: true, closing: true } : t)));
    const cleanupTimer = setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
      toastTimersRef.current.delete(id);
      closingRef.current.delete(id);
    }, 250);
    toastTimersRef.current.set(id, [cleanupTimer]);
  }, []);

  const scheduleRemoval = useCallback((id: string, duration: number) => {
    if (closingRef.current.has(id)) return;
    toastTimersRef.current.get(id)?.forEach(clearTimeout);
    const exitTimerId = setTimeout(() => {
      setToasts(prev => prev.map(t => (t.id === id ? { ...t, exiting: true } : t)));
    }, duration - 500);
    const removeTimerId = setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
      toastTimersRef.current.delete(id);
    }, duration);
    toastTimersRef.current.set(id, [exitTimerId, removeTimerId]);
  }, []);

  // A toast with an action waits while the reader points at it or moves focus into it,
  // so keyboard and screen reader users can reach the action before it disappears.
  const holdToast = useCallback((id: string) => {
    if (closingRef.current.has(id)) return;
    toastTimersRef.current.get(id)?.forEach(clearTimeout);
    toastTimersRef.current.delete(id);
    setToasts(prev => prev.map(t => (t.id === id ? { ...t, exiting: false } : t)));
  }, []);

  const addToast = useCallback(
    (message: string, type: 'success' | 'error', options?: ToastOptions) => {
      const id = Math.random().toString(36).substring(2, 9);
      const action = options?.action;
      // Repeating the same action replaces its notice instead of stacking copies over the page.
      // A toast with an action stays: two removals can read the same, and each undo restores its own item.
      setToasts(prev => [
        ...prev.filter(toast => toast.action || toast.message !== message || toast.type !== type),
        { id, message, type, action },
      ]);
      scheduleRemoval(id, action ? ACTION_TOAST_DURATION_MS : TOAST_DURATION_MS);
    },
    [scheduleRemoval]
  );

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach(timers => timers.forEach(clearTimeout));
      toastTimersRef.current.clear();
    };
  }, []);

  const value = useMemo(() => ({ toasts, addToast, removeToast }), [toasts, addToast, removeToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={toastStackRef}
        data-testid="toast-stack"
        className="pointer-events-none fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom,1rem))_+_var(--bottom-dock-tray,0px))] inset-x-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-[max(1rem,env(safe-area-inset-right,1rem))] sm:items-end"
      >
        {toasts.map(toast => (
          <div
            key={toast.id}
            data-testid={`toast-${toast.type}`}
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
            {...(toast.action && {
              onMouseEnter: () => holdToast(toast.id),
              onMouseLeave: (event: React.MouseEvent<HTMLDivElement>) => {
                if (!event.currentTarget.contains(document.activeElement)) {
                  scheduleRemoval(toast.id, ACTION_TOAST_DURATION_MS);
                }
              },
              onFocus: () => holdToast(toast.id),
              onBlur: (event: React.FocusEvent<HTMLDivElement>) => {
                if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) {
                  scheduleRemoval(toast.id, ACTION_TOAST_DURATION_MS);
                }
              },
            })}
            className={`${toast.closing ? 'pointer-events-none' : 'pointer-events-auto'} select-none flex items-center gap-3 rounded-2xl border border-white/12 bg-dark-900/95 px-4 py-3 text-white shadow-elevated backdrop-blur-md transition-all motion-reduce:animate-none ${
              toast.exiting ? 'animate-fade-out-down' : 'animate-fade-in-up'
            }`}
          >
            <div
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                toast.type === 'success'
                  ? 'border-leaf-500/30 bg-leaf-500/20 text-leaf-400'
                  : 'border-cherry-500/30 bg-cherry-500/20 text-cherry-400'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 size={14} className="stroke-[2.5]" aria-hidden="true" />
              ) : (
                <AlertCircle size={14} className="stroke-[2.5]" aria-hidden="true" />
              )}
            </div>
            <span className="text-sm font-semibold tracking-tight text-white/95 break-words [word-break:keep-all]">
              {toast.message}
            </span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  removeToast(toast.id);
                }}
                className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-2.5 text-sm font-bold whitespace-nowrap text-white underline underline-offset-4 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="-mr-1.5 ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 transition-all hover:bg-white/15 hover:text-white motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              aria-label={closeAriaLabel}
            >
              <X size={14} className="stroke-[2.5]" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
