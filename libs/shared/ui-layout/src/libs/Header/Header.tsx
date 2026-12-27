'use client';

import { Button, ContentArea, focusRingClassName, Logo, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { SUBMIT_FORM_URL } from '../../submitFormUrl';
import { HeaderSearchForm } from '../HeaderSearchForm';
import { useHeader } from './useHeader';

export const Header = bind(useHeader, ({ headerUrl, rankingUrl, browseUrl, isRanking, isBrowse, hideSearch }) => {
  const t = useTranslations('Layout.header');
  const common = useTranslations('Common');
  const footer = useTranslations('Layout.footer');

  return (
    // Below md the two-row header scrolls away so page-level sticky bars (such as the product table of contents) keep the reading area.
    <header className="relative z-40 w-full border-b border-border bg-background md:sticky md:top-0">
      <ContentArea>
        <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-3 py-3 sm:gap-x-3 md:min-h-[68px] md:flex-nowrap md:gap-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4 md:shrink-0 md:flex-nowrap md:gap-6">
            <Link
              href={headerUrl}
              aria-label={t('homeLink')}
              className={`${focusRingClassName} flex items-center gap-2 rounded-xl transition-opacity duration-200 motion-reduce:transition-none hover:opacity-80`}
            >
              <Logo size={36} title={t('logoTitle')} />
              <span className="hidden text-base font-bold tracking-tight text-foreground select-none min-[380px]:inline">
                {footer('brandName')}
              </span>
            </Link>
            <nav className="flex flex-wrap items-center gap-0.5 sm:gap-1" aria-label={t('mainMenuAriaLabel')}>
              <Link
                href={rankingUrl}
                aria-current={isRanking ? 'page' : undefined}
                className={`${focusRingClassName} inline-flex items-center min-h-10 pointer-fine:min-h-0 rounded-lg px-2 sm:px-3 py-1.5 text-sm font-medium select-none whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none ${
                  isRanking ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t('ranking')}
              </Link>
              <Link
                href={browseUrl}
                aria-current={isBrowse ? 'page' : undefined}
                className={`${focusRingClassName} inline-flex items-center min-h-10 pointer-fine:min-h-0 rounded-lg px-2 sm:px-3 py-1.5 text-sm font-medium select-none whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none ${
                  isBrowse ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t('browse')}
              </Link>
            </nav>
          </div>
          {!hideSearch && (
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="order-last basis-full flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-input bg-background px-3.5 py-2 md:order-none md:basis-auto"
                >
                  <Skeleton className="h-4 w-4 rounded-full" />
                  <Skeleton className="h-4 w-32 rounded" />
                </div>
              }
            >
              <HeaderSearchForm />
            </Suspense>
          )}
          <div className="ml-auto flex h-max shrink-0 items-center gap-1.5 sm:gap-2.5">
            <Button
              as="a"
              href={SUBMIT_FORM_URL}
              target="_blank"
              rel="noopener noreferrer"
              variant="shadow"
              color="secondary"
              size="sm"
              aria-label={common('opensInNewTab', { label: t('submit') })}
              className="min-h-10 select-none whitespace-nowrap shadow-none hover:shadow-none pointer-fine:min-h-0"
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
