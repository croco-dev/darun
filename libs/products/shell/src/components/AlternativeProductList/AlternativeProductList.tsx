'use client';

import type { ProductBySlugOnAlternativeProductListQuery } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductItem } from '../../uis';
import { AlternativeDescription } from '../AlternativeDescription';
import { CompareWithLink } from '../CompareButton/CompareWithLink';
import { useAlternativeProductList } from './useAlternativeProductList';

type AlternativeProduct = NonNullable<
  ProductBySlugOnAlternativeProductListQuery['productBySlug']
>['alternativeDetails'][number];

type AlternativeProductListReturn = {
  slug: string;
  alternatives: AlternativeProduct[];
  locale?: string;
};

type AlternativeProductListProps = Parameters<typeof useAlternativeProductList>[0];

export const AlternativeProductList = bind<AlternativeProductListProps, AlternativeProductListReturn>(
  useAlternativeProductList,
  ({ slug, alternatives, locale = 'ko' }: AlternativeProductListReturn) => {
    const t = useTranslations('Alternative.list');
    if (alternatives.length === 0) {
      return null;
    }

    return (
      // One row per alternative, so three alternatives never leave an empty grid cell.
      <div role="group" aria-label={t('ariaLabel')} className="flex w-full flex-col gap-3 md:gap-4">
        {alternatives.map(({ product: alternative, reason, difference }) => (
          <div key={alternative.id} className={alternativeCardClassName}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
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
              <div className="shrink-0 self-start">
                <CompareWithLink currentSlug={slug} target={alternative} />
              </div>
            </div>
            <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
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
  "flex min-w-0 flex-1 items-start rounded-xl focus-visible:outline-none after:absolute after:inset-0 after:rounded-card-lg after:content-['']";
