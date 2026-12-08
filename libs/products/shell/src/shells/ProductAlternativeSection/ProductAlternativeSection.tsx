'use client';

import { gql } from '@apollo/client';
import { useQuery, useSuspenseQuery } from '@apollo/client/react';
import {
  ComparableProductAlternativeIdsDocument,
  ProductBySlugOnAlternativeProductListDocument,
} from '@darun/provider-graphql';
import { Button, Layers } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, type ComponentProps } from 'react';
import { AlternativeProductList } from '../../components';
import { useReportMissingSection } from '../../components/ProductMissingSections';
import {
  ProductDetailSection,
  ProductSectionContent,
  ProductSectionLoading,
  productSectionQueryOptions,
} from '../../components/ProductSectionContent';

gql`
  query ComparableProductAlternativeIds($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      comparableAlternativeIds
    }
  }
`;

type ProductAlternativeSectionProps = {
  slug: string;
};

export const ProductAlternativeSection = ({ slug }: ProductAlternativeSectionProps) => {
  const t = useTranslations('Alternative');
  return (
    <Suspense
      fallback={
        <ProductDetailSection id="alternatives" title={t('section.title')}>
          <ProductSectionLoading kind="alternatives" />
        </ProductDetailSection>
      }
    >
      <ProductAlternatives slug={slug} />
    </Suspense>
  );
};

function ProductAlternatives({ slug }: ProductAlternativeSectionProps) {
  const t = useTranslations('Alternative');
  const locale = useLocale();
  const { data, error, refetch } = useSuspenseQuery(ProductBySlugOnAlternativeProductListDocument, {
    ...productSectionQueryOptions,
    variables: { slug, locale },
  });
  const alternatives = data?.productBySlug?.alternativeDetails ?? [];
  const isMissing = !error && alternatives.length === 0;
  useReportMissingSection('alternatives', isMissing);
  if (isMissing) return null;

  return (
    <ProductDetailSection id="alternatives" title={t('section.title')}>
      <ProductSectionContent error={error} refetch={refetch}>
        <ProductAlternativesContent slug={slug} locale={locale} alternatives={alternatives} />
      </ProductSectionContent>
    </ProductDetailSection>
  );
}

function ProductAlternativesContent({
  slug,
  locale,
  alternatives,
}: ComponentProps<typeof AlternativeProductList.ViewComponent>) {
  const t = useTranslations('Alternative');
  const { data, error } = useQuery(ComparableProductAlternativeIdsDocument, {
    variables: { slug, locale: locale ?? 'ko' },
    skip: alternatives.length === 0,
    fetchPolicy: 'no-cache',
    context: { timeout: 3000 },
  });

  return (
    <>
      <AlternativeProductList.ViewComponent
        slug={slug}
        alternatives={alternatives}
        locale={locale}
        comparableIds={data?.productBySlug?.comparableAlternativeIds}
      />
      {error && <output className="block text-sm text-muted-foreground">{t('list.comparisonUnavailable')}</output>}
      <div className="flex justify-center pt-2">
        <Button
          as={Link}
          href={`/${locale}/products/${encodeURIComponent(slug)}/alternatives`}
          variant="shadow"
          color="secondary"
          size="md"
          className="gap-2"
        >
          <Layers size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
          {t('section.moreButton')}
        </Button>
      </div>
    </>
  );
}
