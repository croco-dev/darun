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

const PRODUCTS_BY_TAG_QUERY = gql`
  query ProductsByTagOnSection($tagId: ID!, $locale: String!, $after: String) {
    productsByTag(tagId: $tagId, locale: $locale, first: 24, after: $after) {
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

type ProductPage = {
  totalCount: number;
  edges: Array<{ node: Product }>;
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
};

type CollectionQueryData = {
  productsByCategory?: ProductPage;
  categoryBySlug?: Category | null;
  productsByTag?: ProductPage;
};

type Collection =
  | { kind: 'category'; slug: string; discovery?: ReactNode }
  | { kind: 'tag'; id: string; label: string };

export function CategoryProductSection({ slug, discovery }: Readonly<{ slug: string; discovery?: ReactNode }>) {
  const locale = useLocale();
  return (
    <CollectionProducts key={`${locale}:${slug}`} locale={locale} collection={{ kind: 'category', slug, discovery }} />
  );
}

export function TagProductSection({ id, label }: Readonly<{ id: string; label: string }>) {
  const locale = useLocale();
  return <CollectionProducts key={`${locale}:${id}`} locale={locale} collection={{ kind: 'tag', id, label }} />;
}

function useCollectionProducts(locale: string, collection: Collection) {
  const isCategory = collection.kind === 'category';
  const query = isCategory ? PRODUCTS_BY_CATEGORY_QUERY : PRODUCTS_BY_TAG_QUERY;
  const variables = isCategory ? { slug: collection.slug, locale } : { tagId: collection.id, locale };
  const pageKey = isCategory ? 'productsByCategory' : 'productsByTag';
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState(false);
  const pendingRequest = useRef<symbol | null>(null);
  useEffect(
    () => () => {
      pendingRequest.current = null;
    },
    []
  );
  const { data, client } = useSuspenseQuery<CollectionQueryData>(query, {
    fetchPolicy: 'network-only',
    variables,
  });

  const page = data[pageKey];
  if (!page) throw new Error('Missing product collection');
  const loadMore = async () => {
    const after = page.pageInfo.endCursor;
    if (pendingRequest.current || !page.pageInfo.hasNextPage || !after) return;
    const request = Symbol();
    pendingRequest.current = request;
    setLoadingMore(true);
    setPageError(false);
    try {
      const { data: next } = await client.query<CollectionQueryData>({
        query,
        variables: { ...variables, after },
        fetchPolicy: 'no-cache',
        errorPolicy: 'none',
      });
      if (pendingRequest.current !== request) return;
      const nextPage = next?.[pageKey];
      if (!nextPage) throw new Error('Missing product collection page');
      client.cache.updateQuery<CollectionQueryData>({ query, variables }, previous => {
        const previousPage = previous?.[pageKey];
        if (previousPage?.pageInfo.endCursor !== after) return previous;
        const existingIds = new Set(previousPage.edges.map(edge => edge.node.id));
        return {
          ...next,
          [pageKey]: {
            ...nextPage,
            edges: [...previousPage.edges, ...nextPage.edges.filter(edge => !existingIds.has(edge.node.id))],
          },
        };
      });
    } catch {
      if (pendingRequest.current === request) setPageError(true);
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setLoadingMore(false);
      }
    }
  };
  return { page, category: data.categoryBySlug, loadMore, loadingMore, pageError };
}

function CollectionProducts({ locale, collection }: Readonly<{ locale: string; collection: Collection }>) {
  const t = useTranslations('category');
  const { page, category, loadMore, loadingMore, pageError } = useCollectionProducts(locale, collection);
  const products = page.edges.map(edge => edge.node);
  const isKorean = locale === 'ko';
  const categoryLabel = (isKorean ? category?.labelKo : category?.labelEn) ?? '';
  const { label, subtitle, emptyLabel, emptyDescription, icon, discovery } =
    collection.kind === 'category'
      ? {
          label: categoryLabel,
          subtitle: t('subtitle', { category: categoryLabel }),
          emptyLabel: t('empty'),
          emptyDescription: t('emptyDescription'),
          icon: getCategoryIcon(collection.slug),
          discovery: collection.discovery,
        }
      : {
          label: collection.label,
          subtitle: t('tagSubtitle', { tag: collection.label }),
          emptyLabel: t('tagEmpty'),
          emptyDescription: t('tagEmptyDescription'),
          icon: '#',
          discovery: undefined,
        };
  const source = collection.kind;
  const formattedCount = page.totalCount.toLocaleString(locale);
  const englishCount = `${formattedCount} ${page.totalCount === 1 ? 'tool' : 'tools'}`;
  const countLabel = isKorean ? `${formattedCount}개 도구` : englishCount;
  const loadingLabel = isKorean ? '불러오는 중…' : 'Loading…';
  const loadMoreLabel = isKorean ? '더 보기' : 'Load more';

  return (
    <SectionWrapper background="transparent" spacing="md">
      <div className="flex flex-col gap-6 md:gap-8">
        <Breadcrumb
          touchTarget
          ariaLabel={isKorean ? '탐색 경로' : 'Breadcrumb'}
          items={[
            { label: isKorean ? '홈' : 'Home', href: `/${locale}` },
            { label, ariaCurrent: 'page' },
          ]}
        />

        <div className="flex items-start gap-4 sm:gap-5">
          <div className="flex h-12 w-12 shrink-0 select-none items-center justify-center rounded-2xl border border-dark-150 bg-surface-100 shadow-2xs sm:h-14 sm:w-14">
            <span aria-hidden="true" className="text-2xl leading-none sm:text-3xl">
              {icon}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 [overflow-wrap:anywhere] [word-break:keep-all] sm:text-3xl">
                {label}
              </h1>
              {products.length > 0 && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex select-none whitespace-nowrap items-center rounded-lg border border-dark-150/80 bg-surface-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-dark-700 shadow-2xs"
                >
                  {countLabel}
                </span>
              )}
            </div>
            <p className="text-sm text-dark-600 [overflow-wrap:anywhere] [word-break:keep-all] sm:text-base">
              {subtitle}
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
              {icon}
            </div>
            <p className="text-base font-extrabold text-dark-900 break-words [word-break:keep-all] sm:text-lg">
              {emptyLabel}
            </p>
            <p className="mt-1 max-w-sm text-sm text-dark-600 break-words [word-break:keep-all]">{emptyDescription}</p>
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
            aria-label={label}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
          >
            {products.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=${source}`}
                source={source}
              />
            ))}
          </div>
        )}
        <p role="status" className="sr-only">
          {isKorean ? `${products.length}개 도구 표시됨` : `${products.length} tools shown`}
        </p>
        {pageError && (
          <p role="alert">
            {isKorean
              ? '목록을 불러오지 못했습니다. 다시 시도해 주세요.'
              : 'Could not load more tools. Please try again.'}
          </p>
        )}
        {page.pageInfo.hasNextPage && (
          <button
            type="button"
            onClick={loadMore}
            aria-disabled={loadingMore}
            aria-busy={loadingMore}
            className="self-center rounded-xl border border-dark-200 px-5 py-3 focus-visible:outline focus-visible:outline-2"
          >
            {loadingMore ? loadingLabel : loadMoreLabel}
          </button>
        )}
      </div>
    </SectionWrapper>
  );
}
