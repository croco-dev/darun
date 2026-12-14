'use client';

import { ChevronRight, focusRingClassName, SectionHeader, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { RecentProductList } from '../../components';

export const RecentProductSection = () => {
  const t = useTranslations();
  const locale = useLocale();

  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-border">
      <div className="flex w-full flex-col gap-5 md:gap-6">
        <SectionHeader
          title={t('home.recent.title')}
          moreLink={
            <Link
              href={`/${locale}/recent`}
              className={`${focusRingClassName} group inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-sm font-semibold text-muted-foreground transition-colors duration-200 ease-out hover:text-foreground motion-reduce:transition-none`}
            >
              <span className="sr-only">{t('home.recent.title')} </span>
              <span>{t('home.recent.more')}</span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
              />
            </Link>
          }
        />
        <RecentProductList />
      </div>
    </SectionWrapper>
  );
};
