'use client';

import type { ProductBySlugOnAlternativeProductListQuery } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductItem } from '../../uis';
import { compareProductHref } from '../../utils/compareProductHref';
import { AlternativeDescription } from '../AlternativeDescription';
import { CompareButton } from '../CompareButton';
import { useAlternativeProductList } from './useAlternativeProductList';

type AlternativeProduct = NonNullable<
  ProductBySlugOnAlternativeProductListQuery['productBySlug']
>['alternativeDetails'][number];

type AlternativeProductListReturn = {
  slug: string;
  alternatives: AlternativeProduct[];
  locale?: string;
  comparableIds?: readonly string[];
};

type AlternativeProductListProps = Parameters<typeof useAlternativeProductList>[0];

export const AlternativeProductList = bind<AlternativeProductListProps, AlternativeProductListReturn>(
  useAlternativeProductList,
  ({ slug, alternatives, locale = 'ko', comparableIds }: AlternativeProductListReturn) => {
    const t = useTranslations('Alternative.list');
    if (alternatives.length === 0) {
      return null;
    }

    return (
      <div
        role="group"
        aria-label={locale === 'ko' ? '비슷한 서비스 목록' : 'Alternative products'}
        className="grid w-full grid-cols-1 gap-3 md:grid-cols-2 md:gap-4"
      >
        {alternatives.map(({ product: alternative, reason, difference }) => (
          <div
            key={alternative.id}
            className="flex h-full flex-wrap items-center justify-between gap-3.5 rounded-card-lg border border-dark-150 bg-white p-4 shadow-card transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-dark-300 hover:shadow-card-hover active:scale-[0.99] motion-reduce:transform-none motion-reduce:transition-none sm:gap-4 sm:p-5"
          >
            <Link
              href={`/${locale}/products/${encodeURIComponent(alternative.slug)}?from=related`}
              className="group flex min-w-0 flex-1 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
            >
              <ProductItem
                name={alternative.name}
                logoUrl={alternative.logoUrl}
                logoSize="small"
                summary={alternative.summary}
                tags={alternative.tags.map(tag => tag.name)}
                tagVariant="square"
                maxTagItems={1}
              />
            </Link>
            <div className="max-w-full shrink-0">
              <CompareButton slug={alternative.slug} source="related" />
            </div>
            <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
            {comparableIds?.includes(alternative.id) && (
              <div className="w-full min-w-0">
                <Link
                  href={compareProductHref(locale, slug, alternative.slug)}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center max-w-full rounded-md px-1 text-sm font-semibold text-dark-900 underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {t('openComparison', { name: alternative.name })}
                </Link>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }
);
