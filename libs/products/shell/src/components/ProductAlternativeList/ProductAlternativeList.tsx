'use client';

import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductFeatureGridList, ProductItem } from '../../uis';
import { AlternativeDescription } from '../AlternativeDescription';
import { CompareButton } from '../CompareButton';
import { useProductAlternativeList } from './useProductAlternativeList';

type ProductAlternativeListViewProps = ReturnType<typeof useProductAlternativeList>;

export const ProductAlternativeList = bind(
  useProductAlternativeList,
  ({ alternatives, locale }: ProductAlternativeListViewProps & { locale?: string }) => {
    const t = useTranslations('Alternative');

    if (!alternatives) return <></>;

    return (
      <div
        role="group"
        aria-label={locale === 'ko' ? '대체 서비스 비교 목록' : 'Alternative products comparison'}
        className="flex flex-col gap-5"
      >
        {alternatives.map(({ product, reason, difference }) => (
          <div
            key={product.id}
            className="rounded-card-lg border border-dark-150 bg-white p-5 shadow-card transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-dark-300 hover:shadow-card-hover motion-reduce:transform-none motion-reduce:transition-none"
          >
            <div className="flex w-full flex-col gap-4">
              <div className="flex flex-row flex-wrap items-start justify-between gap-3 sm:gap-4">
                <Link
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=related`}
                  className="group block min-w-0 flex-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
                >
                  <ProductItem
                    name={product.name}
                    summary={product.summary}
                    logoSize="small"
                    logoUrl={product.logoUrl}
                    tagVariant="square"
                    tags={product.tags.map(tag => tag.name)}
                  />
                </Link>
                <div className="max-w-full shrink-0 pt-0.5 sm:pt-1">
                  <CompareButton slug={product.slug} source="related" />
                </div>
              </div>
              <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
              {product.features && product.features.length > 0 && (
                <>
                  <div className="w-full border-t border-dashed border-dark-200/80" />
                  <div className="flex flex-col gap-3">
                    <p className="text-sm font-semibold text-dark-900 break-words [word-break:keep-all]">
                      {t('list.feature.title')}
                    </p>
                    <ProductFeatureGridList
                      features={product.features.map(item => ({
                        ...item,
                        summary: item.summary ?? undefined,
                      }))}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
        <div className="flex justify-center pt-2">
          <Link
            href={`/${locale}/search/product`}
            className="group inline-flex rounded-xl transition-transform active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
          >
            <Button as="span" variant="shadow" color="secondary" size="md">
              <span className="select-none whitespace-nowrap">{t('list.browseMore')}</span>
            </Button>
          </Link>
        </div>
      </div>
    );
  }
);
