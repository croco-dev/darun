'use client';

import { Button, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { Suspense, useState } from 'react';
import { ProductAlternativeList } from '../../components/ProductAlternativeList';
import { useProductAlternativeList } from '../../components/ProductAlternativeList/useProductAlternativeList';
import { AlternativeCardsSkeleton } from './AlternativeCardsSkeleton';
import { MigrationAlternatives } from './MigrationAlternatives';
import { useHasMigrationInfo } from './useHasMigrationInfo';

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
  // A shared link to the data-transfer view keeps both views even when the service has no verified details.
  const showViewSwitch = useHasMigrationInfo(slug) || migrationView;
  return (
    <div className="flex flex-col gap-5">
      {showViewSwitch && (
        <div role="group" aria-label={t('view')} className="flex flex-wrap gap-2">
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
      )}
      {showMigration ? (
        <MigrationAlternatives key={slug} slug={slug} />
      ) : (
        <Suspense
          fallback={
            <>
              <output className="sr-only">{t('migration.loading')}</output>
              <AlternativeCardsSkeleton />
            </>
          }
        >
          <RecommendedAlternatives slug={slug} alternativeSnapshot={alternativeSnapshot} />
        </Suspense>
      )}
    </div>
  );
};

function RecommendedAlternatives({ slug, alternativeSnapshot }: AlternativeProductSectionProps) {
  const t = useTranslations('Alternative');
  const result = useProductAlternativeList({
    slug,
    alternativeSnapshot,
  });

  const { alternatives, locale, failure } = result;
  if (!failure && !alternatives?.length) {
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
      <ProductAlternativeList.ViewComponent {...result} />
    </section>
  );
}
