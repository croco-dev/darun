'use client';

import { Button, ContentArea, Logo } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { HeaderLoginButton } from '../HeaderLoginButton';
import { HeaderSearchForm } from '../HeaderSearchForm';
import { useHeader } from './useHeader';

export const Header = bind(useHeader, ({ headerUrl, rankingUrl, browseUrl, isRanking, isBrowse }) => {
  const t = useTranslations('Layout.header');
  const locale = useLocale();

  return (
    // Below md the two-row header scrolls away so page-level sticky bars (such as the product table of contents) keep the reading area.
    <header className="relative z-40 w-full border-b border-border bg-background/85 shadow-2xs backdrop-blur-md md:sticky md:top-0">
      <ContentArea>
        <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-3 py-3 sm:gap-x-3 md:flex-nowrap md:gap-6">
          <div className="flex shrink-0 items-center gap-2 sm:gap-4 md:gap-6">
            <Link
              href={headerUrl}
              className="block rounded-xl transition-opacity duration-200 motion-reduce:transition-none hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
            >
              <Logo size={36} title={t('logoTitle')} />
            </Link>
            <nav className="flex items-center gap-0.5 sm:gap-1" aria-label={t('mainMenuAriaLabel')}>
              <Link
                href={rankingUrl}
                aria-current={isRanking ? 'page' : undefined}
                className={`inline-flex items-center min-h-10 pointer-fine:min-h-0 rounded-xl px-2 sm:px-3 py-1.5 text-sm font-semibold select-none whitespace-nowrap active:scale-95 motion-reduce:transform-none transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 ${
                  isRanking
                    ? 'border border-dark-150/80 bg-surface-100/90 font-bold text-dark-900 shadow-2xs'
                    : 'text-muted-foreground hover:bg-surface-100/80 hover:text-foreground'
                }`}
              >
                {t('ranking')}
              </Link>
              <Link
                href={browseUrl}
                aria-current={isBrowse ? 'page' : undefined}
                className={`inline-flex items-center min-h-10 pointer-fine:min-h-0 rounded-xl px-2 sm:px-3 py-1.5 text-sm font-semibold select-none whitespace-nowrap active:scale-95 motion-reduce:transform-none transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 ${
                  isBrowse
                    ? 'border border-dark-150/80 bg-surface-100/90 font-bold text-dark-900 shadow-2xs'
                    : 'text-muted-foreground hover:bg-surface-100/80 hover:text-foreground'
                }`}
              >
                {t('browse')}
              </Link>
            </nav>
          </div>
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                className="order-last basis-full flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-dark-150 bg-white px-3.5 py-2 shadow-button md:order-none md:basis-auto"
              >
                <div className="h-4 w-4 animate-pulse rounded-full bg-gradient-to-r from-surface-100 via-surface-200 to-surface-100 motion-reduce:animate-none" />
                <div className="h-4 w-32 animate-pulse rounded bg-gradient-to-r from-surface-100 via-surface-200 to-surface-100 motion-reduce:animate-none" />
              </div>
            }
          >
            <HeaderSearchForm />
          </Suspense>
          <div className="ml-auto flex h-max shrink-0 items-center gap-1.5 sm:gap-2.5">
            <HeaderLoginButton />
            <Button
              as="a"
              href="https://forms.gle/nDPFKAYSuoGg2J3MA"
              target="_blank"
              rel="noopener noreferrer"
              variant="shadow"
              color="primary"
              size="sm"
              aria-label={locale === 'ko' ? `${t('submit')} (새 창에서 열림)` : `${t('submit')} (opens in a new tab)`}
              className="min-h-10 select-none whitespace-nowrap active:scale-[0.98] pointer-fine:min-h-0 motion-reduce:transform-none motion-reduce:transition-none"
            >
              <span className="sm:hidden">{t('submitShort')}</span>
              <span className="hidden sm:inline">{t('submit')}</span>
            </Button>
          </div>
        </div>
      </ContentArea>
    </header>
  );
});
