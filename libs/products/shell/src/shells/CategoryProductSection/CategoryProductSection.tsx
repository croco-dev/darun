'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { Breadcrumb, Button, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ProductCard } from '../../components';
import { getCategoryIcon } from '../CategoryNavigationSection/CategoryNavigationSection';

const PRODUCTS_BY_CATEGORY_QUERY = gql`
  query ProductsByCategoryOnSection($slug: String!, $locale: String!, $after: String) {
    productsByCategory(slug: $slug, locale: $locale, first: 24, after: $after) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          name
          slug
          logoUrl
          summary
          voteCount
          tags {
            id
            name
          }
        }
      }
    }
    categoryBySlug(slug: $slug) {
      id
      slug
      labelKo
      labelEn
    }
  }
`;

type Product = {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  summary?: string | null;
  voteCount: number | null;
  tags: Array<{
    id: string;
    name: string;
  }>;
};

type Category = {
  id: string;
  slug: string;
  labelKo: string;
  labelEn: string;
};

type ProductsByCategoryQueryData = {
  productsByCategory: {
    totalCount: number;
    edges: Array<{ node: Product }>;
    pageInfo: { hasNextPage: boolean; endCursor?: string | null };
  };
  categoryBySlug?: Category | null;
};

export function CategoryProductSection({ slug, discovery }: { slug: string; discovery?: ReactNode }) {
  const locale = useLocale();
  return <CategoryProducts key={`${locale}:${slug}`} slug={slug} locale={locale} discovery={discovery} />;
}

function CategoryProducts({ slug, locale, discovery }: { slug: string; locale: string; discovery?: ReactNode }) {
  const t = useTranslations('category');
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState(false);
  const pendingRequest = useRef<symbol | null>(null);
  useEffect(
    () => () => {
      pendingRequest.current = null;
    },
    []
  );
  const { data, client } = useSuspenseQuery<ProductsByCategoryQueryData>(PRODUCTS_BY_CATEGORY_QUERY, {
    // Admin category changes do not invalidate this client's cached listing.
    fetchPolicy: 'network-only',
    variables: {
      slug,
      locale,
    },
  });

  const products = data.productsByCategory.edges.map(edge => edge.node);
  const totalCount = data.productsByCategory.totalCount;
  const loadMore = async () => {
    const after = data.productsByCategory.pageInfo.endCursor;
    if (pendingRequest.current || !data.productsByCategory.pageInfo.hasNextPage || !after) return;
    const request = Symbol();
    pendingRequest.current = request;
    setLoadingMore(true);
    setPageError(false);
    try {
      const { data: nextPage } = await client.query<ProductsByCategoryQueryData>({
        query: PRODUCTS_BY_CATEGORY_QUERY,
        variables: { slug, locale, after },
        fetchPolicy: 'no-cache',
        errorPolicy: 'none',
      });
      if (pendingRequest.current !== request) return;
      if (!nextPage) throw new Error('Missing category page');
      client.cache.updateQuery<ProductsByCategoryQueryData>(
        {
          query: PRODUCTS_BY_CATEGORY_QUERY,
          variables: { slug, locale },
        },
        previous => {
          if (!previous || previous.productsByCategory.pageInfo.endCursor !== after) return previous;
          const existingIds = new Set(previous.productsByCategory.edges.map(edge => edge.node.id));
          return {
            ...nextPage,
            productsByCategory: {
              ...nextPage.productsByCategory,
              edges: [
                ...previous.productsByCategory.edges,
                ...nextPage.productsByCategory.edges.filter(edge => !existingIds.has(edge.node.id)),
              ],
            },
          };
        }
      );
    } catch {
      if (pendingRequest.current === request) setPageError(true);
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setLoadingMore(false);
      }
    }
  };
  const category = data.categoryBySlug;
  const categoryLabel = category ? (locale === 'ko' ? category.labelKo : category.labelEn) : '';
  const emptyLabel = t('empty');
  const categoryIcon = getCategoryIcon(slug);

  return (
    <SectionWrapper background="transparent" spacing="md">
      <div className="flex flex-col gap-6 md:gap-8">
        <Breadcrumb
          ariaLabel={locale === 'ko' ? '탐색 경로' : 'Breadcrumb'}
          items={[
            { label: locale === 'ko' ? '홈' : 'Home', href: `/${locale}` },
            { label: categoryLabel, ariaCurrent: 'page' },
          ]}
        />

        <div className="flex items-start gap-4 sm:gap-5">
          <div className="flex h-12 w-12 shrink-0 select-none items-center justify-center rounded-2xl border border-dark-150 bg-surface-100 shadow-2xs sm:h-14 sm:w-14">
            <span aria-hidden="true" className="text-2xl leading-none sm:text-3xl">
              {categoryIcon}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 [overflow-wrap:anywhere] [word-break:keep-all] sm:text-3xl">
                {categoryLabel}
              </h1>
              {products.length > 0 && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex select-none whitespace-nowrap items-center rounded-lg border border-dark-150/80 bg-surface-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-dark-700 shadow-2xs"
                >
                  {locale === 'ko'
                    ? `${totalCount.toLocaleString(locale)}개 도구`
                    : `${totalCount.toLocaleString(locale)} ${totalCount === 1 ? 'tool' : 'tools'}`}
                </span>
              )}
            </div>
            <p className="text-sm text-dark-600 [overflow-wrap:anywhere] [word-break:keep-all] sm:text-base">
              {t('subtitle', { category: categoryLabel })}
            </p>
          </div>
        </div>

        {products.length > 0 && discovery}
        {products.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-dark-200/80 bg-surface-50/50 px-6 py-14 text-center sm:py-16">
            <div
              aria-hidden="true"
              className="mb-3.5 flex h-14 w-14 shrink-0 select-none items-center justify-center rounded-2xl border border-dark-150 bg-surface-100 text-2xl leading-none shadow-2xs"
            >
              {categoryIcon}
            </div>
            <p className="text-base font-extrabold text-dark-900 break-words [word-break:keep-all] sm:text-lg">
              {emptyLabel}
            </p>
            <p className="mt-1 max-w-sm text-sm text-dark-600 break-words [word-break:keep-all]">
              {t('emptyDescription')}
            </p>
            <div className="mt-5">
              <Link
                href={`/${locale}/search/product`}
                className="group inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                <Button
                  as="span"
                  variant="shadow"
                  color="primary"
                  size="md"
                  className="active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none"
                >
                  <span className="select-none whitespace-nowrap">{t('browseAll')}</span>
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div
            role="group"
            aria-label={categoryLabel}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
          >
            {products.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=category`}
                source="category"
              />
            ))}
          </div>
        )}
        <p role="status" className="sr-only">
          {locale === 'ko' ? `${products.length}개 도구 표시됨` : `${products.length} tools shown`}
        </p>
        {pageError && (
          <p role="alert">
            {locale === 'ko'
              ? '목록을 불러오지 못했습니다. 다시 시도해 주세요.'
              : 'Could not load more tools. Please try again.'}
          </p>
        )}
        {data.productsByCategory.pageInfo.hasNextPage && (
          <button
            type="button"
            onClick={loadMore}
            aria-disabled={loadingMore}
            aria-busy={loadingMore}
            className="self-center rounded-xl border border-dark-200 px-5 py-3 focus-visible:outline focus-visible:outline-2"
          >
            {loadingMore ? (locale === 'ko' ? '불러오는 중…' : 'Loading…') : locale === 'ko' ? '더 보기' : 'Load more'}
          </button>
        )}
      </div>
    </SectionWrapper>
  );
}
