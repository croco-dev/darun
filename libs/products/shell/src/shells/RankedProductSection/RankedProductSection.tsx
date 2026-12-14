'use client';

import { Breadcrumb, PageHeading, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { RankedProductList } from '../../components';
import { RecentlyVotedProductList } from '../../components/RecentlyVotedProductList';

export const RankedProductSection = ({ recent = false }: { recent?: boolean }) => {
  const t = useTranslations('Ranking');
  const locale = useLocale();
  const isKo = locale === 'ko';
  const rankingHref = `/${locale}/ranking`;
  const rankingLabel = isKo ? '인기 랭킹' : 'Ranking';

  return (
    <SectionWrapper background="transparent" spacing="md">
      <div className="flex flex-col gap-5 sm:gap-6 md:gap-8">
        <Breadcrumb
          data-testid="breadcrumb-ranking"
          ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
          items={[
            { label: isKo ? '홈' : 'Home', href: `/${locale}` },
            ...(recent
              ? [
                  { label: rankingLabel, href: rankingHref },
                  { label: t('recent.link'), ariaCurrent: 'page' as const },
                ]
              : [{ label: rankingLabel, ariaCurrent: 'page' as const }]),
          ]}
        />
        <PageHeading
          title={recent ? t('recent.title') : t('section.title')}
          subtitle={recent ? t('recent.description') : t('section.description')}
        />
        <Link
          href={recent ? rankingHref : `${rankingHref}/recent`}
          className="inline-flex min-h-10 pointer-fine:min-h-0 w-fit items-center rounded-md text-sm font-semibold text-foreground underline underline-offset-4 hover:text-dark-950 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          {recent ? t('recent.back') : t('recent.link')}
        </Link>
        {recent ? (
          <section aria-label={t('recent.title')} tabIndex={-1}>
            <RecentlyVotedProductList />
          </section>
        ) : (
          <RankedProductList />
        )}
      </div>
    </SectionWrapper>
  );
};
