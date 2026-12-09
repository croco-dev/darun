'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from '../i18n/navigation';

const LOCALES = ['ko', 'en'] as const;

export const LocaleToggle = () => {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const toggle = () => {
    const nextLocale = locale === 'ko' ? 'en' : 'ko';
    router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: nextLocale });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      toggle();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={locale === 'ko' ? '언어 변경' : 'Change language'}
      onKeyDown={handleKeyDown}
      className="inline-flex gap-0.5 rounded-full border border-border bg-background p-0.5"
    >
      {LOCALES.map(loc => {
        const isActive = locale === loc;
        return (
          <button
            key={loc}
            type="button"
            onClick={isActive ? undefined : toggle}
            aria-checked={isActive}
            role="radio"
            aria-label={loc === 'ko' ? '한국어' : 'English'}
            tabIndex={isActive ? 0 : -1}
            className={`
              inline-flex min-h-10 min-w-11 pointer-fine:min-h-0 pointer-fine:min-w-0 items-center justify-center rounded-full px-3 py-1 text-xs font-semibold select-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 motion-reduce:transition-none
              ${isActive ? 'bg-muted text-foreground cursor-default' : 'bg-transparent text-muted-foreground hover:text-foreground cursor-pointer'}
            `}
          >
            {loc === 'ko' ? 'Ko' : 'En'}
          </button>
        );
      })}
    </div>
  );
};
