'use client';

import { useQuery } from '@apollo/client/react';
import { ComparableProductAlternativeIdsDocument } from '@darun/provider-graphql';
import { Button, EmptyState, Layers, SectionHeader } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { ProductAlternativeList } from '../../components/ProductAlternativeList';
import { useProductAlternativeList } from '../../components/ProductAlternativeList/useProductAlternativeList';

type AlternativeProductSectionProps = {
  slug: string;
  alternativeSnapshot?: string;
};

export const AlternativeProductSection = ({ slug, alternativeSnapshot }: AlternativeProductSectionProps) => {
  const t = useTranslations('Alternative');
  const { alternatives, locale } = useProductAlternativeList({ slug, alternativeSnapshot });
  const comparable = useQuery(ComparableProductAlternativeIdsDocument, {
    variables: { slug, locale },
    skip: !alternatives?.length,
    fetchPolicy: 'no-cache',
    context: { timeout: 3000 },
  });

  if (!alternatives?.length) {
    return (
      <section className="flex flex-col gap-4 md:gap-5">
        <SectionHeader title={t('more.title')} subtitle={t('more.description')} />
        <div data-testid="alt-empty" className="rounded-card-lg border border-dashed border-border bg-muted/50">
          <EmptyState
            icon={<Layers size={20} aria-hidden="true" />}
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
    <section className="flex flex-col gap-4 md:gap-5">
      <SectionHeader title={t('more.title')} subtitle={t('more.description')} />
      <ProductAlternativeList.ViewComponent
        slug={slug}
        alternatives={alternatives}
        locale={locale}
        comparableIds={comparable.data?.productBySlug?.comparableAlternativeIds}
      />
      {comparable.error && (
        <output className="block text-sm text-muted-foreground">{t('list.comparisonUnavailable')}</output>
      )}
    </section>
  );
};
