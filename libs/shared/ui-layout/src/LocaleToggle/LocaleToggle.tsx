'use client';

import { focusRingClassName } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '../i18n/navigation';

const LOCALES = ['ko', 'en'] as const;

export const LocaleToggle = () => {
  const locale = useLocale();
  const t = useTranslations('Layout');
  const router = useRouter();
  const pathname = usePathname();

  const switchLocale = (nextLocale: (typeof LOCALES)[number]) => {
    router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: nextLocale });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Alt or Cmd with an arrow is the browser's own back and forward shortcut.
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      switchLocale(locale === 'ko' ? 'en' : 'ko');
    }
  };

  // React replays a form submitted before hydration, while a click handler would miss that press.
  return (
    <form action={formData => switchLocale(formData.get('locale') === 'en' ? 'en' : 'ko')}>
      <div
        role="radiogroup"
        aria-label={t('changeLanguage')}
        onKeyDown={handleKeyDown}
        className="inline-flex gap-0.5 rounded-full border border-border bg-background p-0.5"
      >
        {LOCALES.map(loc => {
          const isActive = locale === loc;
          return (
            <button
              key={loc}
              type={isActive ? 'button' : 'submit'}
              name="locale"
              value={loc}
              aria-checked={isActive}
              role="radio"
              aria-label={loc === 'ko' ? '한국어' : 'English'}
              tabIndex={isActive ? 0 : -1}
              className={`${focusRingClassName} inline-flex min-h-10 min-w-11 pointer-fine:min-h-0 pointer-fine:min-w-0 items-center justify-center rounded-full px-3 py-1 text-xs font-semibold select-none transition-colors duration-150 motion-reduce:transition-none
              ${isActive ? 'bg-muted text-foreground cursor-default' : 'bg-transparent text-muted-foreground hover:text-foreground cursor-pointer'}
            `}
            >
              {loc === 'ko' ? 'Ko' : 'En'}
            </button>
          );
        })}
      </div>
    </form>
  );
};
