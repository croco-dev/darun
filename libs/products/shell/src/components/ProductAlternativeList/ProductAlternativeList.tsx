'use client';

import { ChevronDown } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductFeatureGridList, ProductItem } from '../../uis';
import { AlternativeDescription } from '../AlternativeDescription';
import {
  alternativeCardClassName,
  alternativeCardLinkClassName,
} from '../AlternativeProductList/AlternativeProductList';
import { CompareWithLink } from '../CompareButton';
import { useProductAlternativeList } from './useProductAlternativeList';

type ProductAlternativeListViewProps = ReturnType<typeof useProductAlternativeList> & {
  /** Only alternatives that share comparison criteria with this product get a compare link. */
  comparableIds?: readonly string[];
};

export const ProductAlternativeList = bind(
  useProductAlternativeList,
  ({ slug, alternatives, locale, comparableIds }: ProductAlternativeListViewProps) => {
    const t = useTranslations('Alternative');

    if (!alternatives) return <></>;

    return (
      <div
        role="group"
        aria-label={locale === 'ko' ? '대체 서비스 비교 목록' : 'Alternative products comparison'}
        className="flex flex-col gap-4"
      >
        {alternatives.map(({ product, reason, difference }) => (
          <div key={product.id} className={alternativeCardClassName}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <Link
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=related`}
                className={alternativeCardLinkClassName}
              >
                <ProductItem
                  name={product.name}
                  summary={product.summary}
                  logoSize="small"
                  logoUrl={product.logoUrl}
                  tagVariant="square"
                  tags={product.tags.map(tag => tag.name)}
                  maxTagItems={2}
                />
              </Link>
              {comparableIds?.includes(product.id) && (
                <div className="shrink-0 self-start">
                  <CompareWithLink currentSlug={slug} target={product} />
                </div>
              )}
            </div>
            <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
            {product.features && product.features.length > 0 && (
              <details className="group/features relative z-10 rounded-xl border border-border">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
                  {t('list.feature.toggle', { count: product.features.length })}
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-muted-foreground transition-transform group-open/features:rotate-180 motion-reduce:transition-none"
                  />
                </summary>
                <div className="border-t border-border p-3">
                  <ProductFeatureGridList
                    features={product.features.map(item => ({
                      ...item,
                      summary: item.summary ?? undefined,
                    }))}
                  />
                </div>
              </details>
            )}
          </div>
        ))}
      </div>
    );
  }
);
