import { ApolloLink, Observable } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { SUBMIT_FORM_URL } from '@darun/ui-layout';
import { getTranslations } from 'next-intl/server';
import { NextRequest, NextResponse } from 'next/server';
import { graphql } from '../../../../../../libs/__generated__/gql';
import {
  ProductDiscontinuationNoticeOnDetailDocument,
  RecentlyVotedProductsOnRankingDocument,
} from '../../../../../../libs/__generated__/graphql';
import { sortCategories } from '../../../../app/[locale]/categories/sortCategories';
import { getClient } from '../../../../app/getServerClient';
import { ABOUT_SECTION_IDS } from '../../../../lib/about';
import { collectPages } from '../../../../lib/collect-pages';
import { isShowableSlug } from '../../../../lib/compare/isShowableSlug';
import { readComparisonColumn } from '../../../../lib/compare/readComparisonColumn';
import { readComparisonFeatures } from '../../../../lib/compare/readComparisonFeatures';
import { appendVary } from '../../../../lib/seo/accept';
import {
  buildAboutMarkdown,
  buildCategoryMarkdown,
  buildCompareMarkdown,
  buildDiscontinuationNoticeMarkdown,
  buildHomeMarkdown,
  buildMagazineIndexMarkdown,
  buildMagazineMarkdown,
  buildNotFoundMarkdown,
  buildProductAlternativesMarkdown,
  buildProductMarkdown,
  buildRankingMarkdown,
  buildRecentRankingMarkdown,
  buildMissingPartnerCompareMarkdown,
  buildSameServiceCompareMarkdown,
} from '../../../../lib/seo/markdown-builder';
import {
  absolutePublicUrl,
  isPublicLocale,
  magazineCanonicalUrl,
  normalizeLocale,
  PublicLocale,
} from '../../../../lib/seo/url';

export const dynamic = 'force-dynamic';

const PRODUCT_QUERY = graphql(`
  query ProductOnMarkdown($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      name
      slug
      summary
      description
      updatedAt
      publishedAt
      tags {
        name
      }
      features {
        name
        emoji
        summary
      }
      company: ownedCompany {
        name
      }
      links {
        title
        url: link
        role
      }
      alternativeDetails {
        reason
        difference
        product {
          name
          slug
          summary
        }
      }
    }
  }
`);

const PRODUCT_ALTERNATIVES_QUERY = graphql(`
  query ProductAlternativesOnMarkdown($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      name
      slug
      alternativeDetails {
        reason
        difference
        product {
          name
          slug
          summary
        }
      }
    }
  }
`);

const COMPARE_PRODUCT_QUERY = graphql(`
  query CompareProductOnMarkdown($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      name
      slug
      summary
      description
    }
  }
`);

const CATEGORIES_QUERY = graphql(`
  query CategoriesOnMarkdown {
    publicProductCategories {
      id
      slug
      labelKo
      labelEn
    }
  }
`);

const PRODUCTS_BY_CATEGORY_QUERY = graphql(`
  query ProductsByCategoryOnMarkdown($slug: String!, $locale: String!, $after: String) {
    productsByCategory(slug: $slug, locale: $locale, first: 100, after: $after) {
      edges {
        node {
          id
          name
          slug
          summary
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

const CATEGORY_QUERY = graphql(`
  query CategoryBySlugOnMarkdown($slug: String!) {
    categoryBySlug(slug: $slug) {
      id
      slug
      labelKo
      labelEn
    }
  }
`);

const RANKED_PRODUCTS_QUERY = graphql(`
  query RankedProductsOnMarkdown($first: Int!, $locale: String!) {
    rankedProducts(first: $first, locale: $locale) {
      id
      name
      slug
      summary
      voteCount
    }
  }
`);

const MAGAZINE_QUERY = graphql(`
  query MagazineOnMarkdown($slug: String!) {
    magazineBySlug(slug: $slug) {
      id
      title
      slug
      content
      publishedAt
      updatedAt
      author {
        name
      }
      featuredProducts {
        id
        name
        slug
      }
    }
  }
`);

const MAGAZINE_INDEX_QUERY = graphql(`
  query PublishedMagazinesForMagazineIndexMarkdown($first: Int!, $after: String) {
    publishedMagazines(first: $first, after: $after) {
      edges {
        node {
          slug
          title
          summary
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

type RouteParams = {
  params: Promise<{ path?: string[] }>;
};

export async function GET(req: NextRequest, props: RouteParams): Promise<NextResponse> {
  return handleMarkdownRequest(req, props, false);
}

export async function HEAD(req: NextRequest, props: RouteParams): Promise<NextResponse> {
  return handleMarkdownRequest(req, props, true);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const requireSuccessfulTransport = new ApolloLink(
  (operation, forward) =>
    new Observable(observer =>
      forward(operation).subscribe({
        next(result) {
          const response: Response | undefined = operation.getContext()['response'];
          const isGraphQLRequestError =
            response?.status === 400 &&
            !result.data &&
            result.errors?.length &&
            result.errors.every(error => error.path === undefined);
          if (response && !response.ok && !isGraphQLRequestError) {
            observer.error(new Error(`GraphQL HTTP request failed with status ${response.status}`));
            return;
          }
          observer.next(result);
        },
        error: error => observer.error(error),
        complete: () => observer.complete(),
      })
    )
);

async function readDocument<T, K extends keyof T>(query: Promise<{ data: T | undefined }>, field: K) {
  try {
    const { data } = await query;
    return data?.[field];
  } catch (error) {
    if (
      CombinedGraphQLErrors.is(error) &&
      error.errors.length > 0 &&
      error.errors.every(
        ({ path, extensions }) =>
          path?.length === 1 && path[0] === field && (extensions?.code === 'NOT_FOUND' || extensions?.code === 404)
      )
    ) {
      return null;
    }
    throw error;
  }
}

function buildErrorMarkdown(locale: PublicLocale): string {
  const isKo = locale === 'ko';
  return [
    `# ${isKo ? '일시적인 오류가 발생했습니다' : 'Something went wrong'}`,
    '',
    isKo
      ? '마크다운 문서를 생성하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.'
      : 'An error occurred while generating the markdown document. Please try again shortly.',
    '',
    `- [${isKo ? '홈' : 'Home'}](${absolutePublicUrl(locale, '')})`,
  ].join('\n');
}

async function handleMarkdownRequest(req: NextRequest, props: RouteParams, isHead: boolean): Promise<NextResponse> {
  const { path = [] } = await props.params;

  // First segment is locale
  const rawLocale = path[0];
  const locale: PublicLocale = isPublicLocale(rawLocale ?? '') ? normalizeLocale(rawLocale) : 'ko';
  const subPath = isPublicLocale(rawLocale ?? '') ? path.slice(1) : path;
  const isMagazineIndex = subPath[0] === 'magazines' && subPath.length === 1;
  const magazineSlug = subPath[0] === 'magazines' && subPath.length === 2 ? subPath[1] : undefined;

  const isSiblingMd = req.headers.get('x-darun-sibling-md') === '1';
  const canonicalPathname = isPublicLocale(rawLocale ?? '') ? `/${subPath.join('/')}` : `/${path.join('/')}`;

  const canonicalUrl =
    magazineSlug === undefined
      ? absolutePublicUrl(isMagazineIndex ? 'ko' : locale, canonicalPathname)
      : magazineCanonicalUrl(magazineSlug);

  const client = getClient({ static: true, beforeHttpLink: requireSuccessfulTransport });

  const createResponse = (body: string, status = 200, options: { noindex?: boolean; noStore?: boolean } = {}) => {
    const headers = new Headers();
    headers.set('Content-Type', 'text/markdown; charset=utf-8');
    headers.set('Cache-Control', 'no-store');
    headers.set('Vary', appendVary(req.headers.get('Vary'), 'Accept'));
    if (options.noStore) headers.set('Cache-Control', 'no-store');

    if (isSiblingMd || options.noindex || status === 404) {
      headers.set('X-Robots-Tag', 'noindex, follow');
    }

    if (isSiblingMd) {
      headers.set('Link', `<${canonicalUrl}>; rel="canonical"`);
    }

    return new NextResponse(isHead ? null : body, {
      status,
      headers,
    });
  };

  try {
    // 1. Home route
    if (subPath.length === 0) {
      const [catResult, rankResult] = await Promise.all([
        client.query({ query: CATEGORIES_QUERY }),
        client.query({
          query: RANKED_PRODUCTS_QUERY,
          variables: { first: 10, locale },
        }),
      ]);

      const categories = sortCategories(catResult.data?.publicProductCategories ?? [], locale).map(c => ({
        slug: c.slug,
        label: locale === 'ko' ? c.labelKo : c.labelEn,
      }));

      const body = buildHomeMarkdown({
        locale,
        categories,
        featuredProducts: rankResult.data?.rankedProducts ?? [],
      });
      return createResponse(body);
    }

    // 2. Ranking route
    if (subPath.length === 1 && subPath[0] === 'ranking') {
      const result = await client.query({
        query: RANKED_PRODUCTS_QUERY,
        variables: { first: 30, locale },
      });

      const body = buildRankingMarkdown({
        locale,
        products: result.data?.rankedProducts ?? [],
      });
      return createResponse(body);
    }

    if (subPath.length === 2 && subPath[0] === 'ranking' && subPath[1] === 'recent') {
      const { data } = await client.query({ query: RecentlyVotedProductsOnRankingDocument, variables: { locale } });
      const ranking = data?.recentlyVotedProducts;
      if (!ranking) throw new Error('Missing recent ranking');
      const t = await getTranslations({ locale, namespace: 'Ranking.recent' });
      return createResponse(
        buildRecentRankingMarkdown({
          locale,
          title: t('title'),
          period: t('period', { period: `${ranking.startsAt} – ${ranking.endsAt}` }),
          entries: ranking.entries,
          empty: t('empty'),
          back: t('back'),
          formatVotes: count => t('votes', { count }),
        })
      );
    }

    // 3. About route
    if (subPath.length === 1 && subPath[0] === 'about') {
      const t = await getTranslations({ locale, namespace: 'About' });
      const body = buildAboutMarkdown({
        locale,
        title: t('title'),
        subtitle: t('subtitle'),
        sections: ABOUT_SECTION_IDS.map(id => ({
          title: t(`sections.${id}.title`),
          description: t(`sections.${id}.description`),
        })),
        contact: {
          title: t('contact.title'),
          description: t('contact.description'),
          link: { title: t('contact.link'), url: SUBMIT_FORM_URL },
        },
      });
      return createResponse(body);
    }

    // 4. Products: detail or alternatives
    if (subPath[0] === 'products' && subPath.length >= 2) {
      const slug = safeDecode(subPath[1] ?? '');
      const isAlternatives = subPath.length === 3 && subPath[2] === 'alternatives';
      if (!slug || (subPath.length !== 2 && !isAlternatives)) {
        return createResponse(buildNotFoundMarkdown({ locale }), 404);
      }

      // 4a. /products/:slug/alternatives
      if (isAlternatives) {
        const product = await readDocument(
          client.query({
            query: PRODUCT_ALTERNATIVES_QUERY,
            variables: { slug, locale },
            fetchPolicy: 'no-cache',
            context: { fetchOptions: { cache: 'no-store' } },
          }),
          'productBySlug'
        );
        if (!product) {
          return createResponse(buildNotFoundMarkdown({ locale }), 404);
        }
        const body = buildProductAlternativesMarkdown({
          locale,
          product: { name: product.name, slug: product.slug },
          alternatives: product.alternativeDetails.map(({ product, reason, difference }) => ({
            ...product,
            reason,
            difference,
          })),
        });
        return createResponse(body, 200, { noindex: product.alternativeDetails.length === 0, noStore: true });
      }

      // 4b. /products/:slug
      const product = await readDocument(
        client.query({
          query: PRODUCT_QUERY,
          variables: { slug, locale },
          fetchPolicy: 'no-cache',
          context: { fetchOptions: { cache: 'no-store' } },
        }),
        'productBySlug'
      );
      if (!product) {
        const notice = await readDocument(
          client.query({
            query: ProductDiscontinuationNoticeOnDetailDocument,
            variables: { slug },
            fetchPolicy: 'no-cache',
            context: { fetchOptions: { cache: 'no-store' } },
          }),
          'productDiscontinuationNotice'
        );
        if (!notice) return createResponse(buildNotFoundMarkdown({ locale }), 404);
        const t = await getTranslations({ locale, namespace: 'DiscontinuationNotice' });
        return createResponse(
          buildDiscontinuationNoticeMarkdown({
            locale,
            notice,
            title: t('title', { name: notice.name }),
            endedOn: t('endedOn'),
            officialNotice: t('officialNotice'),
            successor: t('successor'),
            unconfirmed: t('unconfirmed'),
            alternatives: t('alternatives'),
          })
        );
      }

      const body = buildProductMarkdown({
        locale,
        product,
        alternatives: product.alternativeDetails.map(({ product, reason, difference }) => ({
          ...product,
          reason,
          difference,
        })),
      });
      return createResponse(body, 200, { noStore: true });
    }

    // 5. Category: /categories/:slug
    if (subPath[0] === 'categories' && subPath.length === 2) {
      const slug = safeDecode(subPath[1] ?? '');
      if (!slug) return createResponse(buildNotFoundMarkdown({ locale }), 404);

      const [category, products] = await Promise.all([
        readDocument(
          client.query({
            query: CATEGORY_QUERY,
            variables: { slug },
          }),
          'categoryBySlug'
        ),
        collectPages(async after => {
          const { data } = await client.query({
            query: PRODUCTS_BY_CATEGORY_QUERY,
            variables: { slug, locale, after },
          });
          if (!data?.productsByCategory) throw new Error('Missing category product page');
          return data.productsByCategory;
        }),
      ]);

      if (!category) {
        return createResponse(buildNotFoundMarkdown({ locale }), 404);
      }

      const body = buildCategoryMarkdown({
        locale,
        category: {
          slug: category.slug,
          label: locale === 'ko' ? category.labelKo : category.labelEn,
        },
        products,
      });
      return createResponse(body);
    }

    // 6. Compare: /compare/:slug1/:slug2
    if (subPath[0] === 'compare' && subPath.length === 3) {
      const slug1 = safeDecode(subPath[1] ?? '');
      const slug2 = safeDecode(subPath[2] ?? '');
      if (!slug1 || !slug2) return createResponse(buildNotFoundMarkdown({ locale }), 404);

      const readProduct = (slug: string) =>
        readDocument(client.query({ query: COMPARE_PRODUCT_QUERY, variables: { slug, locale } }), 'productBySlug');
      const [prod1, prod2] = await Promise.all([readProduct(slug1), readProduct(slug2)]);

      if (!prod1 || !prod2) {
        const known = prod1 ?? prod2;
        const missingSlug = prod1 ? slug2 : slug1;
        if (!known || !isShowableSlug(missingSlug)) return createResponse(buildNotFoundMarkdown({ locale }), 404);
        const t = await getTranslations({ locale, namespace: 'Compare' });
        return createResponse(
          buildMissingPartnerCompareMarkdown({
            locale,
            product: known,
            title: t('missing.title'),
            description: t('missing.description', { slug: missingSlug }),
            alternatives: t('missing.alternatives', { name: known.name }),
          }),
          404
        );
      }

      // A previous address leads to the same service, so the services are told apart by id rather than by slug.
      if (prod1.id === prod2.id) {
        const t = await getTranslations({ locale, namespace: 'Compare' });
        return createResponse(
          buildSameServiceCompareMarkdown({
            locale,
            canonicalUrl,
            product: prod1,
            title: t('same.title'),
            description: t('same.description', { name: prod1.name }),
            alternatives: t('missing.alternatives', { name: prod1.name }),
          }),
          200,
          { noindex: true }
        );
      }

      const [[firstFeatures, secondFeatures], columns, t] = await Promise.all([
        readComparisonFeatures(client, slug1, slug2, locale),
        Promise.all([
          readComparisonColumn(client, prod1.slug, locale),
          readComparisonColumn(client, prod2.slug, locale),
        ]),
        getTranslations({ locale, namespace: 'Compare' }),
      ]);
      const body = buildCompareMarkdown({
        locale,
        product1: { ...prod1, featureComparison: firstFeatures },
        product2: { ...prod2, featureComparison: secondFeatures },
        columns,
        formatLabel: key => t(`table.${key}`),
        formatShared: name => t('table.sharedFeature', { name }),
      });
      // Strategy A: compare pages have NO_INDEX_ROBOTS
      return createResponse(body, 200, { noindex: true });
    }

    if (isMagazineIndex) {
      const articles = await collectPages(async after => {
        const { data } = await client.query({
          query: MAGAZINE_INDEX_QUERY,
          variables: { first: 100, after },
          fetchPolicy: 'no-cache',
        });
        if (!data) throw new Error('Missing published magazine list');
        return data.publishedMagazines;
      });

      const t = await getTranslations({ locale, namespace: 'Magazine.index' });
      const body = buildMagazineIndexMarkdown({
        locale,
        title: t('title'),
        empty: t('empty'),
        home: t('home'),
        search: t('search'),
        articles,
      });
      return createResponse(body, 200, { noindex: locale === 'en' });
    }

    // 7. Magazine: /magazines/:slug
    if (magazineSlug !== undefined) {
      if (!magazineSlug) return createResponse(buildNotFoundMarkdown({ locale }), 404);

      const mag = await readDocument(
        client.query({
          query: MAGAZINE_QUERY,
          variables: { slug: magazineSlug },
        }),
        'magazineBySlug'
      );
      if (!mag) {
        return createResponse(buildNotFoundMarkdown({ locale }), 404);
      }

      const products = mag.featuredProducts ?? [];
      const t = products.length ? await getTranslations({ locale, namespace: 'Magazine.info' }) : undefined;
      const body = buildMagazineMarkdown({
        locale,
        magazine: {
          id: mag.id,
          title: mag.title,
          slug: mag.slug,
          body: mag.content,
          publishedAt: mag.publishedAt,
          authorName: mag.author?.name,
        },
        featuredProducts: t ? { title: t('featuredProducts'), products } : undefined,
      });
      // Magazines in en are noindex per ko-only magazine policy
      const noindex = locale === 'en';
      return createResponse(body, 200, { noindex });
    }

    // Unmatched route -> 404
    return createResponse(buildNotFoundMarkdown({ locale }), 404);
  } catch (error) {
    console.error('Error serving markdown representation:', error);
    return createResponse(buildErrorMarkdown(locale), 500, { noindex: true });
  }
}
