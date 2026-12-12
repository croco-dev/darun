'use client';

import { TIER_CRITERIA_URL } from '@/utils/tier';
import { cn, focusRingClassName, Menu, X } from '@darun/ui';
import { Link, usePathname } from '@darun/utils-router';
import { useRef, useState } from 'react';
import { useDismissableDetails } from './use-dismissable-details';

const navItems = [
  { name: '랭킹', href: '/' },
  { name: '모두 보기', href: '/apps' },
  { name: '새로운 앱', href: '/new' },
  { name: '티어 변경', href: '/changes' },
  { name: '평가 기준', href: TIER_CRITERIA_URL, external: true },
];

function isItemActive(pathname: string, href: string) {
  if (href === '/') {
    return pathname === '/';
  }

  return pathname.startsWith(href);
}

function NavLinks({
  pathname,
  itemClassName,
  onNavigate,
}: {
  pathname: string;
  itemClassName: (isActive: boolean) => string;
  onNavigate?: () => void;
}) {
  return navItems.map(item => {
    const isActive = !item.external && isItemActive(pathname, item.href);

    return (
      <Link
        key={item.href}
        href={item.href}
        target={item.external ? '_blank' : undefined}
        rel={item.external ? 'noopener noreferrer' : undefined}
        className={cn(focusRingClassName, itemClassName(isActive))}
        aria-current={isActive ? 'page' : undefined}
        onClick={onNavigate}
      >
        {item.name}
      </Link>
    );
  });
}

export function HeaderNav() {
  const pathname = usePathname();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = useDismissableDetails(detailsRef);

  return (
    <>
      <nav aria-label="주요 메뉴" className="hidden items-center gap-1 md:flex">
        <NavLinks
          pathname={pathname}
          itemClassName={isActive =>
            cn(
              'inline-flex min-h-10 items-center rounded-lg px-2.5 text-sm transition-colors motion-reduce:transition-none',
              isActive ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
            )
          }
        />
      </nav>

      <details ref={detailsRef} className="relative md:hidden" onToggle={event => setIsOpen(event.currentTarget.open)}>
        <summary
          aria-label={isOpen ? '메뉴 닫기' : '메뉴 열기'}
          className={cn(
            'flex size-10 cursor-pointer list-none items-center justify-center rounded-xl text-foreground hover:bg-muted [&::-webkit-details-marker]:hidden',
            focusRingClassName
          )}
        >
          {isOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
        </summary>
        <nav
          aria-label="주요 메뉴"
          className="absolute left-0 top-full z-50 mt-2 flex w-48 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-card border border-border bg-background p-1.5 shadow-dropdown"
        >
          <NavLinks
            pathname={pathname}
            onNavigate={() => close()}
            itemClassName={isActive =>
              cn(
                'flex min-h-10 items-center rounded-xl px-3 text-sm',
                isActive
                  ? 'bg-muted font-semibold text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )
            }
          />
        </nav>
      </details>
    </>
  );
}
