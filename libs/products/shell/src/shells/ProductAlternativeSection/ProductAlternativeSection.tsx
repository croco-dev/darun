'use client';

import { gql } from '@apollo/client';
import { useQuery, useSuspenseQuery } from '@apollo/client/react';
import {
  ComparableProductAlternativeIdsDocument,
  ProductBySlugOnAlternativeProductListDocument,
} from '@darun/provider-graphql';
import { Button, cn, EmptyState, focusRingClassName, Layers, SectionHeader } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, type ComponentProps } from 'react';
import { AlternativeProductList } from '../../components';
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

// The detail page shows the first few; the alternatives page holds the full list.
const DETAIL_ALTERNATIVE_LIMIT = 3;

function ProductAlternatives({ slug }: ProductAlternativeSectionProps) {
  const t = useTranslations('Alternative');
  const locale = useLocale();
  const { data, error, refetch } = useSuspenseQuery(ProductBySlugOnAlternativeProductListDocument, {
    ...productSectionQueryOptions,
    variables: { slug, locale },
  });
  const alternatives = data?.productBySlug?.alternativeDetails ?? [];
  const migrationLink = (
    <Link
      className={cn('self-start text-sm font-semibold underline underline-offset-4', focusRingClassName)}
      href={`/${locale}/products/${encodeURIComponent(slug)}/alternatives?view=migration`}
    >
      {t('migration.title')}
    </Link>
  );
  if (!error && alternatives.length === 0) {
    // Without a section id the empty section keeps its heading but stays out of the table of contents.
    return (
      <section className="flex flex-col gap-4 md:gap-5">
        <SectionHeader title={t('section.title')} />
        {migrationLink}
        <EmptyState
          size="inline"
          title={t('empty.title')}
          action={
            <Link
              href={`/${locale}/search/product`}
              className={cn(
                'inline-flex min-h-10 items-center rounded-md text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground pointer-fine:min-h-0',
                focusRingClassName
              )}
            >
              {t('empty.button')}
            </Link>
          }
        />
      </section>
    );
  }

  return (
    <ProductDetailSection id="alternatives" title={t('section.title')}>
      {migrationLink}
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
  const hasMore = alternatives.length > DETAIL_ALTERNATIVE_LIMIT;
  // Only alternatives sharing a comparison criterion with this product get a compare link.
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
        alternatives={alternatives.slice(0, DETAIL_ALTERNATIVE_LIMIT)}
        locale={locale}
        comparableIds={data?.productBySlug?.comparableAlternativeIds}
      />
      {error && <output className="block text-sm text-muted-foreground">{t('list.comparisonUnavailable')}</output>}
      {hasMore && (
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
            {t('section.moreButtonCount', { count: alternatives.length })}
          </Button>
        </div>
      )}
    </>
  );
}
