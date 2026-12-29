'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { Breadcrumb, Button, Chip, EmptyState, PageHeading, SectionWrapper, pageFrameClassName } from '@darun/ui';
import { Link, useExpandedList } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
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
      publishedWindow?: { since: number; openedAt: number };
      savedControls?: ReactNode;
    }
  | { kind: 'tag'; id: string; label: string };

export function CategoryProductSection({
  slug,
  publishedWindow,
  savedControls,
}: Readonly<{
  slug: string;
  publishedWindow?: { since: number; openedAt: number };
  savedControls?: ReactNode;
}>) {
  const locale = useLocale();
  return (
    <CollectionProducts
      key={`${locale}:${slug}`}
      locale={locale}
      collection={{ kind: 'category', slug, publishedWindow, savedControls }}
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
  const focusProduct = useRef<string>(null);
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
  const appendPage = (nextPage: ProductPage, after?: string | null) =>
    client.cache.updateQuery<CollectionQueryData>({ query, variables }, previous => {
      const previousPage = previous?.[pageKey];
      if (!previousPage || (after && previousPage.pageInfo.endCursor !== after)) return previous;
      const existingIds = new Set(previousPage.edges.map(edge => edge.node.id));
      return {
        ...previous,
        [pageKey]: {
          ...nextPage,
          edges: [...previousPage.edges, ...nextPage.edges.filter(edge => !existingIds.has(edge.node.id))],
        },
      };
    });
  const rememberPage = useExpandedList<ProductPage>({
    list: `${collection.kind}:${locale}:${isCategory ? collection.slug : collection.id}`,
    firstCursor: page.pageInfo.endCursor,
    rowCount: page.edges.length,
    restore: pages => pages.forEach(saved => appendPage(saved)),
  });
  const loadMore = async (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget;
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
      // The button disappears with the last page, so focus continues at the first service it added.
      if (!nextPage.pageInfo.hasNextPage && button.ownerDocument.activeElement === button) {
        const shownIds = new Set(page.edges.map(edge => edge.node.id));
        focusProduct.current =
          (nextPage.edges.find(edge => !shownIds.has(edge.node.id)) ?? page.edges.at(-1))?.node.id ?? null;
      }
      appendPage(nextPage, after);
      rememberPage(nextPage, new Set([...page.edges, ...nextPage.edges].map(edge => edge.node.id)).size);
    } catch {
      if (pendingRequest.current === request) setPageError(true);
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setLoadingMore(false);
      }
    }
  };
  return { page, category: data.categoryBySlug, loadMore, loadingMore, pageError, focusProduct };
}

function CollectionProducts({ locale, collection }: Readonly<{ locale: string; collection: Collection }>) {
  const t = useTranslations('category');
  const common = useTranslations('Common');
  const { page, category, loadMore, loadingMore, pageError, focusProduct } = useCollectionProducts(locale, collection);
  const products = page.edges.map(edge => edge.node);
  const categoryLabel = (locale === 'ko' ? category?.labelKo : category?.labelEn) ?? '';
  const { label, emptyLabel, emptyDescription } =
    collection.kind === 'category'
      ? { label: categoryLabel, emptyLabel: t('empty'), emptyDescription: t('emptyDescription') }
      : { label: collection.label, emptyLabel: t('tagEmpty'), emptyDescription: t('tagEmptyDescription') };
  const source = collection.kind;
  const countLabel = t('count', { count: page.totalCount });

  return (
    <SectionWrapper background="transparent" spacing="none" className={pageFrameClassName}>
      <div className="flex flex-col gap-6 md:gap-8">
        <Breadcrumb
          locale={locale}
          items={[
            { label: common('home'), href: `/${locale}` },
            ...(collection.kind === 'category' ? [{ label: t('allCategories'), href: `/${locale}/categories` }] : []),
            { label, ariaCurrent: 'page' },
          ]}
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col items-start gap-2">
            {collection.kind === 'tag' && (
              <Chip variant="square" color="outlineGray">
                {t('tagLabel')}
              </Chip>
            )}
            <PageHeading size="sm" title={label} subtitle={products.length > 0 ? countLabel : undefined} />
          </div>
          {collection.kind === 'category' && collection.savedControls}
        </div>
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
          />
        ) : (
          <div
            role="group"
            aria-label={label}
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
          >
            {products.map(product => (
              <div
                key={product.id}
                className="min-w-0"
                ref={item => {
                  if (item && focusProduct.current === product.id) {
                    focusProduct.current = null;
                    if (item.ownerDocument.activeElement === item.ownerDocument.body) item.querySelector('a')?.focus();
                  }
                }}
              >
                <ProductCard
                  product={product}
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=${source}`}
                  source={source}
                  showCategory={false}
                  compareSource={source}
                >
                  {collection.kind === 'category' &&
                    collection.publishedWindow !== undefined &&
                    product.publishedAt &&
                    Date.parse(product.publishedAt) > collection.publishedWindow.since &&
                    Date.parse(product.publishedAt) <= collection.publishedWindow.openedAt && (
                      <p className="mt-2 text-sm font-semibold text-primary">{t('newlyPublished')}</p>
                    )}
                </ProductCard>
              </div>
            ))}
          </div>
        )}
        <p role="status" className="sr-only">
          {t('shown', { count: products.length })}
        </p>
        {pageError && <EmptyState tone="error" title={t('loadMoreFailed')} />}
        {page.pageInfo.hasNextPage && (
          <Button
            variant="shadow"
            color="secondary"
            onClick={loadMore}
            aria-disabled={loadingMore}
            aria-busy={loadingMore}
            className="self-center"
          >
            {loadingMore ? t('loadingMore') : t('loadMore')}
          </Button>
        )}
      </div>
    </SectionWrapper>
  );
}
