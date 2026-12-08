'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import type { ProductBySlugOnAlternativeProductListQuery } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductItem } from '../../uis';
import { compareProductHref } from '../../utils/compareProductHref';
import { AlternativeDescription } from '../AlternativeDescription';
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
          <div key={alternative.id} className={alternativeCardClassName}>
            <Link
              href={`/${locale}/products/${encodeURIComponent(alternative.slug)}?from=related`}
              className={alternativeCardLinkClassName}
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
            <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
            {comparableIds?.includes(alternative.id) && (
              <div className="relative z-10 w-full min-w-0">
                <Link
                  href={compareProductHref(locale, slug, alternative.slug)}
                  prefetch={false}
                  data-testid="compare-with-link"
                  onClick={() =>
                    track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
                      productSlug: alternative.slug,
                      action: 'navigate',
                      source: 'related',
                      compareCount: 2,
                      targetSlug: slug,
                    })
                  }
                  className="inline-flex min-h-11 items-center max-w-full rounded-md px-1 text-sm font-semibold text-foreground underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2"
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

// The whole card opens the alternative; the compare link sits above the stretched link.
export const alternativeCardClassName =
  'relative flex h-full flex-col gap-3.5 rounded-card-lg border border-border bg-background p-4 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-border-strong hover:shadow-card-hover has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-offset-2 motion-reduce:transition-none sm:p-5';

export const alternativeCardLinkClassName =
  "flex min-w-0 flex-1 items-center rounded-xl focus-visible:outline-none after:absolute after:inset-0 after:rounded-card-lg after:content-['']";
