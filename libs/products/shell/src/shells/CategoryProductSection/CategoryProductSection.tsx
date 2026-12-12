'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { Breadcrumb, Button, EmptyState, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ProductCard } from '../../components';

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
          publishedAt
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
  publishedAt?: string | null;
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
  | {
      kind: 'category';
      slug: string;
      discovery?: ReactNode;
      publishedWindow?: { since: number; openedAt: number };
      savedControls?: ReactNode;
    }
  | { kind: 'tag'; id: string; label: string };

export function CategoryProductSection({
  slug,
  discovery,
  publishedWindow,
  savedControls,
}: Readonly<{
  slug: string;
  discovery?: ReactNode;
  publishedWindow?: { since: number; openedAt: number };
  savedControls?: ReactNode;
}>) {
  const locale = useLocale();
  return (
    <CollectionProducts
      key={`${locale}:${slug}`}
      locale={locale}
      collection={{ kind: 'category', slug, discovery, publishedWindow, savedControls }}
    />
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
  const { label, emptyLabel, emptyDescription, discovery } =
    collection.kind === 'category'
      ? {
          label: categoryLabel,
          emptyLabel: t('empty'),
          emptyDescription: t('emptyDescription'),
          discovery: collection.discovery,
        }
      : {
          label: collection.label,
          emptyLabel: t('tagEmpty'),
          emptyDescription: t('tagEmptyDescription'),
          discovery: undefined,
        };
  const source = collection.kind;
  const formattedCount = page.totalCount.toLocaleString(locale);
  const englishCount = `${formattedCount} ${page.totalCount === 1 ? 'service' : 'services'}`;
  const countLabel = isKorean ? `서비스 ${formattedCount}개` : englishCount;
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

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere] [word-break:keep-all] sm:text-3xl">
            {label}
          </h1>
          {products.length > 0 && (
            <span role="status" aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
              {countLabel}
            </span>
          )}
        </div>

        {collection.kind === 'category' && collection.savedControls}
        {products.length > 0 && discovery}
        {products.length === 0 ? (
          <EmptyState
            titleAs="p"
            title={emptyLabel}
            description={emptyDescription}
            action={
              <Button as={Link} href={`/${locale}/search/product`} variant="contained" color="secondary" size="md">
                {t('browseAll')}
              </Button>
            }
            className="rounded-card bg-muted"
          />
        ) : (
          <div
            role="group"
            aria-label={label}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
          >
            {products.map(product => (
              <div key={product.id} className="min-w-0">
                {collection.kind === 'category' &&
                  collection.publishedWindow !== undefined &&
                  product.publishedAt &&
                  Date.parse(product.publishedAt) > collection.publishedWindow.since &&
                  Date.parse(product.publishedAt) <= collection.publishedWindow.openedAt && (
                    <span className="text-sm font-semibold text-primary">
                      {isKorean ? '새로 공개' : 'Newly published'}
                    </span>
                  )}
                <ProductCard
                  product={product}
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=${source}`}
                  source={source}
                />
              </div>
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
