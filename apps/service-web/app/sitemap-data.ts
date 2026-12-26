import { gql } from '@apollo/client';
import { MetadataRoute } from 'next';
import { graphql } from '../../../libs/__generated__/gql';
import { collectMagazinePages, type MagazinePage } from '../lib/magazines/collect-pages';
import { getClient } from './getServerClient';
import {
  buildSitemapEntries,
  partitionSitemapEntries,
  SitemapCategory,
  SitemapMagazine,
  SitemapProduct,
  SitemapPartition,
} from './sitemap-entries';

const publishedProductsQuery = gql`
  query PublishedProductsForSitemap($first: Int!, $after: String, $lowerBoundId: String, $upperBoundId: String) {
    publishedProductsForSitemap(
      first: $first
      after: $after
      lowerBoundId: $lowerBoundId
      upperBoundId: $upperBoundId
    ) {
      id
      slug
      updatedAt
      publishedAt
      hasAlternatives
    }
  }
`;

const categoriesQuery = gql`
  query CategoriesForSitemap($first: Int!, $locale: String!) {
    categories(first: $first, locale: $locale) {
      id
      slug
    }
  }
`;

const publishedMagazinesQuery = gql`
  query PublishedMagazinesForSitemap($first: Int!, $after: String) {
    publishedMagazines(first: $first, after: $after) {
      edges {
        node {
          id
          slug
          updatedAt
          publishedAt
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const listPagesQuery = graphql(`
  query ListPagesForSitemap {
    publicProductCategories {
      id
    }
    recentProductsPage(first: 1) {
      products {
        id
      }
    }
    recentFeatureReleases {
      items {
        featureId
      }
    }
    productActionLinks(role: documentation, first: 1) {
      links {
        id
      }
    }
    publicFeatureCriteria {
      id
    }
    productsWithFreeExport {
      products {
        id
      }
    }
  }
`);

async function fetchProductPage(
  after?: string,
  range?: { lowerBoundId: string; upperBoundId: string }
): Promise<SitemapProduct[]> {
  const { data } = await getClient({ static: true }).query<{
    publishedProductsForSitemap: SitemapProduct[];
  }>({
    query: publishedProductsQuery,
    variables: { first: 100, after, ...range },
    fetchPolicy: 'no-cache',
  });
  if (!data?.publishedProductsForSitemap) throw new Error('Missing sitemap products');
  const products = data.publishedProductsForSitemap;
  let previous = after;
  if (products.length > 100) throw new Error('Sitemap page exceeded requested limit');
  for (const product of products) {
    if (!/^[0-9a-z-]{1,26}$/i.test(product.id) || (previous && product.id >= previous)) {
      throw new Error('Sitemap pagination did not advance');
    }
    if (range && (product.id < range.lowerBoundId || product.id > range.upperBoundId)) {
      throw new Error('Sitemap product outside requested range');
    }
    previous = product.id;
  }
  return products;
}

async function fetchCategories(): Promise<SitemapCategory[]> {
  const { data } = await getClient({ static: true }).query<{
    categories: SitemapCategory[];
  }>({
    query: categoriesQuery,
    // GetCategories already reads every category before slicing.
    variables: { first: 2_147_483_647, locale: 'ko' },
    fetchPolicy: 'no-cache',
  });
  if (!data?.categories) throw new Error('Missing sitemap categories');
  return data.categories;
}

async function fetchMagazines(): Promise<SitemapMagazine[]> {
  return collectMagazinePages(async after => {
    const { data } = await getClient({ static: true }).query<{
      publishedMagazines: MagazinePage<SitemapMagazine>;
    }>({
      query: publishedMagazinesQuery,
      variables: { first: 100, after },
      fetchPolicy: 'no-cache',
    });
    if (!data?.publishedMagazines) throw new Error('Missing sitemap magazines');
    return data.publishedMagazines;
  });
}

async function fetchListPaths(): Promise<string[]> {
  const { data } = await getClient({ static: true }).query({ query: listPagesQuery, fetchPolicy: 'no-cache' });
  if (!data) throw new Error('Missing sitemap list pages');
  const featureCount = data.publicFeatureCriteria.length + data.productsWithFreeExport.products.length;
  const counts: [string, number][] = [
    ['/categories', data.publicProductCategories.length],
    ['/recent', data.recentProductsPage.products.length],
    ['/recent/releases', data.recentFeatureReleases.items.length],
    ['/actions', data.productActionLinks.links.length],
    ['/feature-discovery', featureCount],
  ];
  return counts.flatMap(([path, count]) => (count > 0 ? [path] : []));
}

async function getStaticPartitions() {
  return partitionSitemapEntries(
    await buildSitemapEntries({
      fetchProducts: async () => [],
      fetchCategories,
      fetchMagazines,
      fetchListPaths,
    })
  );
}

async function getProductEntries(products: SitemapProduct[]) {
  return buildSitemapEntries({
    fetchProducts: async () => products,
    fetchCategories: async () => [],
    fetchMagazines: async () => [],
    includeFixedRoutes: false,
  });
}

async function getProductPartitions(products: SitemapProduct[]) {
  return partitionSitemapEntries(await getProductEntries(products));
}

export async function discoverSitemapPartitions() {
  const ids = (await getStaticPartitions()).map((_, index) => ({
    id: `static~${index}`,
  }));
  let cursor: string | undefined;
  while (true) {
    const products = await fetchProductPage(cursor);
    if (products.length === 0) break;
    // A fixed range cannot be split again after publication: a cached index
    // would not list any newly created subpartition.
    if ((await getProductPartitions(products)).length !== 1) throw new Error('Sitemap range exceeds XML limits');
    ids.push({
      id: `v2~${products[0].id}~${products[products.length - 1].id}`,
    });
    if (ids.length > 50_000) throw new Error('Sitemap index exceeds URL limit');
    if (products.length < 100) break;
    cursor = products[products.length - 1].id;
  }
  return ids;
}

export function isSitemapPartition(value: string): boolean {
  return /^(static|start|[0-9a-z-]+)~(0|[1-9]\d*)$/i.test(value) || /^v2~[0-9a-z-]{1,26}~[0-9a-z-]{1,26}$/i.test(value);
}

export async function getSitemapPartition(value: string): Promise<MetadataRoute.Sitemap> {
  const rangeMatch = /^v2~([0-9a-z-]{1,26})~([0-9a-z-]{1,26})$/i.exec(value);
  if (rangeMatch) {
    const [, upperBoundId, lowerBoundId] = rangeMatch;
    if (lowerBoundId > upperBoundId) throw new Error('Invalid sitemap range');
    const partition = new SitemapPartition();
    const seenUrls = new Set<string>();
    let productCount = 0;
    let cursor: string | undefined;
    while (true) {
      const page = await fetchProductPage(cursor, {
        lowerBoundId,
        upperBoundId,
      });
      productCount += page.length;
      // Each product needs two locale URLs; also bound reads for malformed
      // source rows whose missing slugs would otherwise produce no entries.
      if (productCount > 25_000) throw new Error('Sitemap range exceeds XML limits');
      for (const entry of await getProductEntries(page)) {
        if (seenUrls.has(entry.url)) continue;
        if (!partition.tryAppend(entry)) throw new Error('Sitemap range exceeds XML limits');
        seenUrls.add(entry.url);
      }
      if (page.length < 100 || page[page.length - 1].id === lowerBoundId) break;
      cursor = page[page.length - 1].id;
    }
    return partition.entries;
  }
  // Cached indexes still reference the original cursor/subpartition URLs.
  const match = /^(static|start|[0-9a-z-]+)~(0|[1-9]\d*)$/i.exec(value);
  if (!match) throw new Error('Invalid sitemap partition');
  const [, cursor, index] = match;
  const partitions =
    cursor === 'static'
      ? await getStaticPartitions()
      : await getProductPartitions(await fetchProductPage(cursor === 'start' ? undefined : cursor));
  const partition = partitions[Number(index)];
  if (!partition) throw new Error('Unknown sitemap partition');
  return partition;
}
