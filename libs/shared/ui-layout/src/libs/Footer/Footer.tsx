'use client';

import { ContentArea, ExternalLink, focusRingClassName, Logo } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { LocaleToggle } from '../../LocaleToggle';
import { SUBMIT_FORM_URL } from '../../submitFormUrl';
import { useFooter } from './useFooter';

export const Footer = bind(useFooter, ({ aboutUrl }) => {
  const t = useTranslations('Layout.footer');
  const common = useTranslations('Common');

  return (
    <footer className="mt-auto border-t border-border bg-surface-50 py-8 md:py-10">
      <ContentArea>
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 select-none">
              <Logo size={22} title={t('brandName')} />
              <span className="text-sm font-semibold tracking-tight text-foreground">{t('brandName')}</span>
              <span aria-hidden="true" className="text-xs text-dark-300">
                /
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                &copy; {new Date().getFullYear()} Croco
              </span>
            </div>
            <nav className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label={t('navigation')}>
              <Link
                href={aboutUrl}
                className={`${focusRingClassName} inline-flex min-h-10 pointer-fine:min-h-0 items-center py-1 text-sm font-medium text-muted-foreground transition-colors duration-150 select-none motion-reduce:transition-none hover:text-foreground focus-visible:rounded-md`}
              >
                {t('about')}
              </Link>
              <a
                href={SUBMIT_FORM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={common('opensInNewTab', { label: t('contact') })}
                className={`${focusRingClassName} group inline-flex min-h-10 pointer-fine:min-h-0 items-center gap-1 py-1 text-sm font-medium text-muted-foreground transition-colors duration-150 select-none motion-reduce:transition-none hover:text-foreground focus-visible:rounded-md`}
              >
                <span>{t('contact')}</span>
                <ExternalLink
                  size={12}
                  className="shrink-0 stroke-[2] text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </a>
            </nav>
            <p className="max-w-xl text-xs leading-relaxed text-muted-foreground break-words break-keep">
              {t('disclaimer')}
            </p>
          </div>
          <div className="flex shrink-0 items-center">
            <LocaleToggle />
          </div>
        </div>
      </ContentArea>
    </footer>
  );
});
