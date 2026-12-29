'use client';

import { Button, LogOut } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import type { MouseEvent } from 'react';
import { type LogoutButtonProps, useLogoutButton } from './useLogoutButton';

export const LogoutButton = bind<
  LogoutButtonProps,
  {
    logout: (event: MouseEvent) => void;
    variant: 'sidebar' | 'contained';
    isLoggingOut: boolean;
  }
>(useLogoutButton, ({ logout, variant, isLoggingOut }) => {
  if (variant === 'contained') {
    return (
      <Button type="button" variant="contained" color="danger" disabled={isLoggingOut} onClick={logout}>
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          {isLoggingOut ? '로그아웃 중...' : '로그아웃'}
        </span>
      </Button>
    );
  }

  return (
    <button
      type="button"
      data-leaves-page
      disabled={isLoggingOut}
      className="flex min-h-10 items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive-subtle hover:text-destructive transition motion-reduce:transition-none outline-none select-none text-left focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed group"
      onClick={logout}
    >
      <LogOut
        className="size-4.5 shrink-0 transition-colors text-muted-foreground group-hover:text-destructive"
        strokeWidth={1.65}
        aria-hidden="true"
      />
      <span className="whitespace-nowrap">{isLoggingOut ? '로그아웃 중...' : '로그아웃'}</span>
    </button>
  );
});
