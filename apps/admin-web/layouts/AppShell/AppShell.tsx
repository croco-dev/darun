'use client';

import { Logo } from '@darun/ui-admin';
import { ChevronDown } from '@darun/ui/icons';
import { Link, usePathname } from '@darun/utils-router';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { releaseAutoRedirect } from '../../features/auth/loginRedirect';
import { Navbar } from '../Navbar';

const adminNavigationId = 'admin-navigation';

function AdminLayout({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(releaseAutoRedirect, []);

  function closeMenu(focusTarget: 'toggle' | 'main') {
    if (!menuOpen) return;

    setMenuOpen(false);
    const toggle = menuToggleRef.current;
    if (toggle && getComputedStyle(toggle).display !== 'none') {
      const target = focusTarget === 'toggle' ? toggle : mainRef.current;
      target?.focus({ preventScroll: true });
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      closeMenu('toggle');
    }
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-muted lg:h-screen lg:flex-row">
      <a
        href="#admin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md focus:ring-2 focus:ring-ring/60"
      >
        본문으로 건너뛰기
      </a>
      <div className="shrink-0" onKeyDown={handleMenuKeyDown}>
        <div className="flex min-h-13 items-center justify-between gap-3 border-b border-border bg-background px-4 py-2 lg:hidden">
          <Link
            href="/"
            onNavigate={() => closeMenu('main')}
            className="flex min-h-10 items-center gap-2 rounded-lg px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Logo size={24} className="shrink-0" />
            <span className="text-sm font-bold text-foreground select-none">다른 관리자</span>
          </Link>
          <button
            ref={menuToggleRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls={adminNavigationId}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            onClick={() => setMenuOpen(open => !open)}
          >
            메뉴
            <ChevronDown
              aria-hidden="true"
              className={`size-4 transition-transform motion-reduce:transition-none ${menuOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
        <Navbar id={adminNavigationId} mobileOpen={menuOpen} onNavigate={() => closeMenu('main')} />
      </div>
      <main
        ref={mainRef}
        id="admin-main-content"
        tabIndex={-1}
        // Leaves room for a form's sticky button row, so a focused field never scrolls underneath it.
        className="relative min-h-0 min-w-0 flex-1 scroll-pb-24 overflow-auto motion-reduce:transition-none focus:outline-none"
      >
        {children}
      </main>
    </div>
  );
}

export const AppShell = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  if (pathname?.startsWith('/auth')) {
    return <div className="w-full min-h-screen bg-muted">{children}</div>;
  }

  return <AdminLayout>{children}</AdminLayout>;
};
