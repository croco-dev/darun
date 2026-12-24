'use client';

import { ChevronDown, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductFeatureGridList, ProductItem } from '../../uis';
import { hasFeaturesToCompare } from '../../utils/compareProductHref';
import { AlternativeDescription } from '../AlternativeDescription';
import {
  alternativeCardClassName,
  alternativeCardLinkClassName,
} from '../AlternativeProductList/AlternativeProductList';
import { CompareWithLink } from '../CompareButton';
import { ProductSectionContent } from '../ProductSectionContent';
import { useProductAlternativeList } from './useProductAlternativeList';

type ProductAlternativeListViewProps = ReturnType<typeof useProductAlternativeList>;

export const ProductAlternativeList = bind(
  useProductAlternativeList,
  ({ slug, alternatives, base, locale, failure }: ProductAlternativeListViewProps) => {
    const t = useTranslations('Alternative');

    if (failure) return <ProductSectionContent {...failure}>{null}</ProductSectionContent>;
    if (!alternatives) return <></>;

    return (
      <div role="group" aria-label={t('list.comparisonAriaLabel')} className="flex flex-col gap-4">
        {alternatives.map(({ product, reason, difference }) => (
          <div key={product.id} className={alternativeCardClassName}>
            <Link
              href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=related`}
              className={alternativeCardLinkClassName}
            >
              <ProductItem
                nameAs="h2"
                name={product.name}
                summary={product.summary}
                logoSize="small"
                logoUrl={product.logoUrl}
              />
            </Link>
            <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
            {/* Where both fit, the comparison shares the toggle's row and stays there while the features open below. */}
            <div className="relative flex min-h-10 flex-col">
              {product.features && product.features.length > 0 && (
                // A text toggle keeps the card short; the features open below it when asked for.
                <details className="group/features relative z-10">
                  <summary
                    className={`${focusRingClassName} inline-flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden`}
                  >
                    <span className="group-open/features:hidden">
                      {t('list.feature.toggle', { count: product.features.length })}
                    </span>
                    <span className="hidden group-open/features:inline">{t('list.feature.hide')}</span>
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-muted-foreground transition-transform group-open/features:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>
                  <div className="pt-3">
                    <ProductFeatureGridList
                      features={product.features.map(item => ({
                        ...item,
                        summary: item.summary ?? undefined,
                      }))}
                    />
                  </div>
                </details>
              )}
              {hasFeaturesToCompare(base, product) && (
                <div className="self-start min-[380px]:absolute min-[380px]:top-0 min-[380px]:right-0">
                  <CompareWithLink currentSlug={slug} target={product} />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }
);
