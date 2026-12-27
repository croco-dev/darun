import { Link } from '@darun/utils-router';
import { HTMLAttributes, ReactNode } from 'react';

import { cn, focusRingClassName } from '../lib/utils';
import { ChevronRight } from './icons';

export type BreadcrumbItem = {
  label: ReactNode;
  href?: string;
  ariaCurrent?: 'page';
};

export type BreadcrumbProps = HTMLAttributes<HTMLElement> & {
  items: BreadcrumbItem[];
  testId?: string;
  ariaLabel?: string;
  locale?: string;
};

export function Breadcrumb({ items, testId, ariaLabel, locale, className, ...props }: BreadcrumbProps) {
  const resolvedTestId = testId ?? (props as { 'data-testid'?: string })['data-testid'];
  const defaultAriaLabel = locale === 'ko' ? '탐색 경로' : 'Breadcrumb';

  const validItems = items.filter(item => item.label !== undefined && item.label !== null && item.label !== '');

  return (
    <nav
      aria-label={ariaLabel ?? defaultAriaLabel}
      className={cn('flex items-center gap-1.5 text-xs sm:text-sm pointer-coarse:-my-2.5', className)}
      {...props}
      {...(resolvedTestId && { 'data-testid': resolvedTestId })}
    >
      <ol className="flex flex-wrap items-center gap-1.5">
        {validItems.map((item, index) => {
          const isLast = index === validItems.length - 1;
          const currentAria = item.ariaCurrent ?? (isLast ? 'page' : undefined);

          return (
            <li key={String(index)} className="flex items-center gap-1.5">
              {item.href ? (
                // On touch the link is 40px tall; the negative margin on the nav keeps that height out of the page spacing.
                // The padding widens a short label such as 「홈」; the negative margin keeps it in place, and 10px a side stays
                // inside the 24px between two links so neighboring targets never overlap.
                <Link
                  href={item.href}
                  className={cn(
                    'inline-flex min-h-10 pointer-fine:-mx-2 pointer-fine:min-h-6 pointer-fine:px-2 pointer-coarse:-mx-2.5 pointer-coarse:px-2.5 items-center max-w-[240px] truncate font-medium text-muted-foreground transition-colors duration-150 motion-reduce:transition-none hover:text-foreground focus-visible:rounded-md sm:max-w-md md:max-w-lg',
                    focusRingClassName
                  )}
                  {...(currentAria && {
                    'aria-current': currentAria,
                  })}
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className="inline-flex min-h-[28px] sm:min-h-0 items-center max-w-[240px] truncate font-semibold text-foreground sm:max-w-md md:max-w-lg"
                  {...(currentAria && {
                    'aria-current': currentAria,
                  })}
                >
                  {item.label}
                </span>
              )}
              {!isLast && (
                <ChevronRight
                  size={12}
                  className="shrink-0 text-dark-400 stroke-[2.25] select-none"
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
