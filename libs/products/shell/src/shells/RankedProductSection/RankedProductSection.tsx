'use client';

import { Breadcrumb, LinkChipGroup, PageHeading, SectionWrapper, pageFrameClassName } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { RankedProductList } from '../../components';
import { RecentlyVotedProductList } from '../../components/RecentlyVotedProductList';

export const RankedProductSection = ({ recent = false }: { recent?: boolean }) => {
  const t = useTranslations('Ranking');
  const locale = useLocale();
  const common = useTranslations('Common');
  const rankingHref = `/${locale}/ranking`;
  const rankingLabel = t('breadcrumb');

  return (
    <SectionWrapper background="transparent" spacing="none" className={pageFrameClassName}>
      <div className="flex flex-col gap-5 sm:gap-6 md:gap-8">
        <Breadcrumb
          data-testid="breadcrumb-ranking"
          locale={locale}
          items={[
            { label: common('home'), href: `/${locale}` },
            ...(recent
              ? [
                  { label: rankingLabel, href: rankingHref },
                  { label: t('view.recent'), ariaCurrent: 'page' as const },
                ]
              : [{ label: rankingLabel, ariaCurrent: 'page' as const }]),
          ]}
        />
        <div className="flex flex-col gap-4">
          <PageHeading size="sm" title={t('section.title')} />
          {/* Both views keep their own address, so each can be linked to and reloaded. */}
          <LinkChipGroup
            variant="segmented"
            label={t('view.label')}
            items={[
              { key: 'overall', href: rankingHref, label: t('view.overall'), current: !recent },
              { key: 'recent', href: `${rankingHref}/recent`, label: t('view.recent'), current: recent },
            ]}
          />
          <p className="text-sm text-muted-foreground break-keep">
            {recent ? t('recent.description') : t('section.description')}
          </p>
        </div>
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
