'use client';

import { Button, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ProductAlternativeList } from '../../components/ProductAlternativeList';
import { useProductAlternativeList } from '../../components/ProductAlternativeList/useProductAlternativeList';
import { MigrationAlternatives } from './MigrationAlternatives';

type AlternativeProductSectionProps = {
  slug: string;
  alternativeSnapshot?: string;
  migrationView?: boolean;
};

export const AlternativeProductSection = ({
  slug,
  alternativeSnapshot,
  migrationView = false,
}: AlternativeProductSectionProps) => {
  const t = useTranslations('Alternative');
  const [showMigration, setShowMigration] = useState(migrationView);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={showMigration ? 'shadow' : 'contained'}
          color={showMigration ? 'secondary' : 'primary'}
          aria-pressed={!showMigration}
          onClick={() => setShowMigration(false)}
        >
          {t('section.title')}
        </Button>
        <Button
          type="button"
          variant={showMigration ? 'contained' : 'shadow'}
          color={showMigration ? 'primary' : 'secondary'}
          aria-pressed={showMigration}
          onClick={() => setShowMigration(true)}
        >
          {t('migration.title')}
        </Button>
      </div>
      {showMigration ? (
        <MigrationAlternatives key={slug} slug={slug} />
      ) : (
        <RecommendedAlternatives slug={slug} alternativeSnapshot={alternativeSnapshot} />
      )}
    </div>
  );
};

function RecommendedAlternatives({ slug, alternativeSnapshot }: AlternativeProductSectionProps) {
  const t = useTranslations('Alternative');
  const { alternatives, locale, comparableIds, comparisonUnavailable } = useProductAlternativeList({
    slug,
    alternativeSnapshot,
  });

  if (!alternatives?.length) {
    return (
      <section aria-label={t('section.title')} className="flex flex-col gap-4 md:gap-5">
        <div data-testid="alt-empty">
          <EmptyState
            title={t('empty.title')}
            titleAs="p"
            description={t('empty.description')}
            action={
              <Button as={Link} href={`/${locale}/search/product`} variant="shadow" color="primary" size="md">
                {t('empty.button')}
              </Button>
            }
          />
        </div>
      </section>
    );
  }

  return (
    <section aria-label={t('section.title')} className="flex flex-col gap-4 md:gap-5">
      <ProductAlternativeList.ViewComponent
        slug={slug}
        alternatives={alternatives}
        locale={locale}
        comparableIds={comparableIds}
        comparisonUnavailable={comparisonUnavailable}
      />
      {comparisonUnavailable && (
        <output className="block text-sm text-muted-foreground">{t('list.comparisonUnavailable')}</output>
      )}
    </section>
  );
}
