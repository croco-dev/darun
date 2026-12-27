import { gql } from '@apollo/client';
import type { useApolloClient } from '@apollo/client/react';
import { compareProductHref } from '@darun/products-shell';
import {
  CompactCategoriesForSearchProductListDocument,
  SearchProductsOnSearchSuggestionsDocument,
  type SearchProductsOnSearchSuggestionsQuery,
} from '@darun/provider-graphql';
import { ALL_CATEGORIES } from '../allCategories';
import { parseSearchIntent, pickNamedProduct, type SearchIntent } from './searchIntent';

gql`
  query SearchProductsOnSearchSuggestions($query: String!, $locale: String!) {
    searchProducts(query: $query, locale: $locale) {
      id
      name
      slug
      logoUrl
    }
  }
`;

type SuggestedProduct = SearchProductsOnSearchSuggestionsQuery['searchProducts'][number];

export type CompareSuggestion = {
  kind: 'compare';
  id: string;
  href: string;
  first: SuggestedProduct;
  second: SuggestedProduct;
};
export type AlternativesSuggestion = { kind: 'alternatives'; id: string; href: string; product: SuggestedProduct };
export type IntentSuggestion = CompareSuggestion | AlternativesSuggestion;
export type SearchSuggestion =
  | IntentSuggestion
  | { kind: 'product'; id: string; href: string; product: SuggestedProduct }
  | { kind: 'category'; id: string; href: string; label: string };

type Client = ReturnType<typeof useApolloClient>;

const MAX_PRODUCTS = 6;
const MAX_CATEGORIES = 2;
const MAX_INTENT_ROWS = 4;

async function searchProducts(client: Client, query: string, locale: string) {
  const { data } = await client.query({
    query: SearchProductsOnSearchSuggestionsDocument,
    variables: { query, locale },
    errorPolicy: 'none',
  });
  return data?.searchProducts ?? [];
}

/** The best match comes first; the rest let an unfinished second name be picked from the list. */
export async function findIntentSuggestions(
  client: Client,
  intent: SearchIntent,
  locale: string
): Promise<IntentSuggestion[]> {
  if (intent.kind === 'alternatives') {
    const product = pickNamedProduct(await searchProducts(client, intent.name, locale), intent.name);
    if (!product) return [];
    return [
      {
        kind: 'alternatives',
        id: `alternatives-${product.id}`,
        href: `/${locale}/products/${encodeURIComponent(product.slug)}/alternatives`,
        product,
      },
    ];
  }

  const [firstMatches, secondMatches] = await Promise.all([
    searchProducts(client, intent.first, locale),
    searchProducts(client, intent.second, locale),
  ]);
  const first = pickNamedProduct(firstMatches, intent.first);
  const best = pickNamedProduct(secondMatches, intent.second);
  if (!first || !best) return [];
  return [best, ...secondMatches.filter(product => product !== best)]
    .filter(second => second.slug !== first.slug)
    .slice(0, MAX_INTENT_ROWS)
    .map(second => ({
      kind: 'compare',
      id: `compare-${second.id}`,
      href: compareProductHref(locale, first.slug, second.slug),
      first,
      second,
    }));
}

async function findCategories(client: Client, query: string, locale: string): Promise<SearchSuggestion[]> {
  const { data } = await client.query({
    query: CompactCategoriesForSearchProductListDocument,
    variables: { first: ALL_CATEGORIES, locale },
    errorPolicy: 'none',
  });
  const wanted = query.normalize('NFC').toLowerCase();
  return (data?.categories ?? [])
    .filter(category => [category.labelKo, category.labelEn].some(label => label.toLowerCase().includes(wanted)))
    .slice(0, MAX_CATEGORIES)
    .map(category => ({
      kind: 'category',
      id: `category-${category.id}`,
      href: `/${locale}/categories/${encodeURIComponent(category.slug)}`,
      label: locale === 'ko' ? category.labelKo : category.labelEn,
    }));
}

/** A lone consonant or Latin letter is still being typed and matches almost every name. */
const isSearchable = (query: string) => query.length > 1 || /[가-힣]/.test(query);

export async function findSearchSuggestions(
  client: Client,
  query: string,
  locale: string
): Promise<SearchSuggestion[]> {
  // An address is answered by the official-site lookup on the results page.
  if (!isSearchable(query) || /^https?:\/\//i.test(query)) return [];
  const intent = parseSearchIntent(query);
  if (intent) return findIntentSuggestions(client, intent, locale);
  const [products, categories] = await Promise.all([
    searchProducts(client, query, locale),
    // The services are the answer; a failed category list must not hide them.
    findCategories(client, query, locale).catch(() => []),
  ]);
  return [
    ...products.slice(0, MAX_PRODUCTS).map((product): SearchSuggestion => ({
      kind: 'product',
      id: product.id,
      href: `/${locale}/products/${encodeURIComponent(product.slug)}?from=search`,
      product,
    })),
    ...categories,
  ];
}
