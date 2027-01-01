'use client';

import { logout } from '@/app/login/actions';
import { Button, cn, focusRingClassName, LogOut, Settings, ShieldCheck, X } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { isRedirectError } from 'next/dist/client/components/redirect-error';
import { useMemo, useRef, useState } from 'react';
import { confirmLosingDrafts } from './admin/unsaved-memos';
import { useDismissableDetails } from './use-dismissable-details';

interface UserMenuProps {
  user: SupabaseUser | null;
  isAdmin: boolean;
}

const menuItemClassName = cn(
  'flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-foreground hover:bg-muted',
  focusRingClassName
);

export function UserMenu({ user, isAdmin }: UserMenuProps) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string>();
  const logoutInFlight = useRef(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const closeMenu = useDismissableDetails(detailsRef);

  const userName = useMemo(() => user?.email?.split('@')[0] ?? '', [user?.email]);
  const initial = userName.slice(0, 1).toUpperCase() || 'D';

  async function handleLogout() {
    // A failed logout stays on this page, so the drafts are kept until the page really goes away.
    if (logoutInFlight.current || !confirmLosingDrafts()) return;
    logoutInFlight.current = true;
    setIsLoggingOut(true);
    setLogoutError(undefined);
    closeMenu();
    try {
      const result = await logout();
      setLogoutError(result.error);
    } catch (error) {
      // Signing out succeeds by redirecting, which the caller receives as an error.
      if (isRedirectError(error)) return;
      setLogoutError('로그아웃하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      logoutInFlight.current = false;
      setIsLoggingOut(false);
    }
  }

  // Signing in is only for administrators, who reach it from /admin; the public header offers no entry.
  if (!user) return null;

  return (
    <div className="relative shrink-0">
      <details ref={detailsRef} className="relative">
        <summary
          aria-label={`${user.email} 계정 메뉴`}
          aria-disabled={isLoggingOut || undefined}
          onClick={event => {
            if (isLoggingOut) event.preventDefault();
          }}
          className={cn(
            'flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-background px-2.5 text-sm text-foreground hover:bg-muted aria-disabled:cursor-wait aria-disabled:opacity-60 sm:px-3 [&::-webkit-details-marker]:hidden',
            focusRingClassName
          )}
        >
          <span
            aria-hidden="true"
            className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground"
          >
            {initial}
          </span>
          {isLoggingOut ? (
            <output>로그아웃 중…</output>
          ) : (
            <span className="hidden max-w-24 truncate sm:block">{userName}</span>
          )}
        </summary>
        <div className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-card border border-border bg-background p-1.5 shadow-dropdown">
          <div className="space-y-1 px-3 py-2">
            <p className="truncate text-sm font-semibold text-foreground">{userName}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <div className="my-1 border-t border-border" />
          <Link href="/settings" className={menuItemClassName} onClick={() => closeMenu()}>
            <Settings className="size-4 text-muted-foreground" aria-hidden="true" />
            설정
          </Link>
          {isAdmin && (
            <Link href="/admin" className={menuItemClassName} onClick={() => closeMenu()}>
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
              관리자 페이지
            </Link>
          )}
          <div className="my-1 border-t border-border" />
          <button
            type="button"
            className={cn(menuItemClassName, 'text-destructive hover:bg-destructive-subtle')}
            disabled={isLoggingOut}
            onClick={() => void handleLogout()}
          >
            <LogOut className="size-4" aria-hidden="true" />
            로그아웃
          </button>
        </div>
      </details>
      {logoutError && (
        <div
          role="alert"
          className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-destructive-border bg-background p-3 text-sm text-foreground shadow-dropdown"
        >
          <div className="flex items-start gap-2">
            <p className="flex-1 pt-2">{logoutError}</p>
            <button
              type="button"
              aria-label="오류 닫기"
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted',
                focusRingClassName
              )}
              onClick={() => setLogoutError(undefined)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <Button
            variant="contained"
            color="secondary"
            size="sm"
            className="mt-2 min-h-10"
            onClick={() => void handleLogout()}
            disabled={isLoggingOut}
          >
            로그아웃 다시 시도
          </Button>
        </div>
      )}
    </div>
  );
}
