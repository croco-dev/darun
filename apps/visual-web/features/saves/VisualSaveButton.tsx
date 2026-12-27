'use client';

import { Bookmark, Button, cn, focusRingClassName, useToast, withObjectParticle } from '@darun/ui';
import { useNavigate } from '@darun/utils-router';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { LoginPromptDialog } from './LoginPromptDialog';
import { useVisualSaveButton } from './useVisualSaveButton';

type VisualSaveButtonProps = {
  kind: 'screenshot' | 'flow';
  id: string;
  enabled: boolean;
  /** `card` is a compact icon beside a thumbnail's title; its status is read only once the card is on screen. */
  appearance?: 'detail' | 'card';
  /** Tells the buttons of one list apart in their accessible names. */
  name?: string;
};

function currentLocation() {
  return typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`;
}

/** Saves to the signed-in account. Signed-out users are asked to log in and come back to the same page. */
export function VisualSaveButton({ kind, id, enabled, appearance = 'detail', name }: VisualSaveButtonProps) {
  const isCard = appearance === 'card';
  const visibilityRef = useRef<HTMLSpanElement>(null);
  const visible = useOnceVisible(visibilityRef, isCard);
  const { saved, status, retryStatus, isToggling, needsLogin, toggleError, toggle, retry } = useVisualSaveButton({
    kind,
    id,
    enabled: enabled && visible,
  });
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [loginOpen, setLoginOpen] = useState(false);
  const [redirectTo, setRedirectTo] = useState('/');

  const kindLabel = kind === 'screenshot' ? '화면' : '플로우';
  const targetLabel = name ? `‘${name}’ ${kindLabel}` : kindLabel;

  const pendingToast = useRef<boolean | null>(null);
  const onClick = () => {
    if (needsLogin) {
      setRedirectTo(currentLocation());
      setLoginOpen(true);
      return;
    }
    if (isCard && status === 'error') {
      retryStatus();
      return;
    }
    pendingToast.current = !saved;
    toggle();
  };

  const retrySave = useCallback(
    (goal: boolean) => {
      pendingToast.current = goal;
      retry();
    },
    [retry]
  );

  // Feedback follows the server's answer, not the click, so a failed write never reads as saved.
  const toastedToggle = useRef(false);
  useEffect(() => {
    if (isToggling) {
      toastedToggle.current = false;
      return;
    }
    const goal = pendingToast.current;
    if (goal === null || toastedToggle.current) return;
    toastedToggle.current = true;
    pendingToast.current = null;
    if (toggleError) {
      if (isCard) {
        addToast(`${withObjectParticle(kindLabel)} 저장하지 못했어요.`, 'error', {
          action: { label: '다시 시도', onClick: () => retrySave(goal) },
        });
      }
      return;
    }
    if (saved === goal) {
      addToast(
        goal ? `${withObjectParticle(kindLabel)} 저장함에 저장했어요.` : `${kindLabel} 저장을 해제했어요.`,
        'success',
        goal ? { action: { label: '저장함 보기', onClick: () => navigate('/saves') } } : undefined
      );
    }
  }, [isToggling, toggleError, saved, isCard, kindLabel, addToast, retrySave, navigate]);

  const ready = status === 'ready';
  const busy = !needsLogin && (status === 'loading' || isToggling);
  const disabled = needsLogin ? false : !enabled || isToggling || (isCard ? status === 'loading' : !ready);
  const label = saved && ready ? '저장됨' : '저장';
  const pressed = !needsLogin && ready ? saved : undefined;

  const loginDialog = (
    <LoginPromptDialog open={loginOpen && needsLogin} onClose={() => setLoginOpen(false)} redirectTo={redirectTo} />
  );

  if (isCard) {
    return (
      <span ref={visibilityRef} className="inline-flex">
        <button
          type="button"
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            onClick();
          }}
          disabled={disabled}
          aria-pressed={pressed}
          aria-busy={busy}
          aria-label={status === 'error' && !needsLogin ? `${targetLabel} 저장 상태 다시 확인` : `${targetLabel} 저장`}
          title={label}
          className={cn(
            'inline-flex size-10 pointer-fine:size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-pressed:text-foreground disabled:cursor-wait disabled:opacity-60',
            focusRingClassName
          )}
        >
          <Bookmark size={16} aria-hidden="true" className={cn(pressed && 'fill-current')} />
        </button>
        {loginDialog}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant={pressed ? 'shadow' : 'contained'}
        color="primary"
        size="md"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={pressed}
        aria-busy={busy}
        className="min-h-11 gap-1.5 motion-reduce:transform-none"
      >
        <Bookmark size={16} className={cn('shrink-0', pressed && 'fill-current')} aria-hidden="true" />
        <span className="whitespace-nowrap">{label}</span>
      </Button>
      {status === 'error' && !needsLogin && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-destructive">저장 상태를 확인하지 못했어요.</span>
          <Button type="button" variant="shadow" size="sm" onClick={retryStatus} className="min-h-11">
            다시 확인
          </Button>
        </div>
      )}
      {toggleError && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-destructive">저장하지 못했어요.</span>
          <Button type="button" variant="shadow" size="sm" onClick={() => retrySave(!saved)} className="min-h-11">
            다시 시도
          </Button>
        </div>
      )}
      {loginDialog}
    </div>
  );
}

function useOnceVisible(ref: RefObject<HTMLElement | null>, watch: boolean) {
  const [visible, setVisible] = useState(() => !watch || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const element = ref.current;
    if (visible || !element) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, visible]);
  return visible;
}
