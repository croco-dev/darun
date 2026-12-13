import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { MagazineArticleGrid } from '@darun/magazines-shell';
import { ContentArea, formatCalendarDate } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import NextLink from 'next/link';
import { graphql } from '../../../../../libs/__generated__/gql';
import { Link } from '../../../i18n/navigation';
import {
  MAGAZINE_FEED_PATH,
  MAGAZINE_FEED_TITLE,
  MAGAZINE_FEED_TYPE,
  MAGAZINE_FEED_URL,
} from '../../../lib/magazines/rss';
import { NO_INDEX_ROBOTS } from '../../../lib/seo/indexability';
import {
  absolutePublicUrl,
  magazineArticlePath,
  markdownSiblingUrl,
  normalizeLocale,
  publicPath,
} from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';

const publishedMagazinesQuery = graphql(`
  query PublishedMagazinesForMagazineIndex($first: Int!, $after: String) {
    publishedMagazines(first: $first, after: $after) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

const publishedMagazinesByAuthorQuery = graphql(`
  query PublishedMagazinesByAuthor($author: ID!, $first: Int!, $after: String) {
    publishedMagazines(authorId: $author, first: $first, after: $after) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

const changedMagazinesQuery = graphql(`
  query ChangedMagazines($first: Int!, $after: String) {
    publishedMagazines(changedOnly: true, first: $first, after: $after) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
          changeReason
          changedAt
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

function isMissingFilter(error: unknown, changed = false): boolean {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return false;
    }
  }
  return (
    Array.isArray(errors) &&
    errors.length > 0 &&
    errors.every(
      error =>
        error?.extensions?.code === 'GRAPHQL_VALIDATION_FAILED' &&
        (changed
          ? [
              'Unknown argument "changedOnly" on field "Query.publishedMagazines".',
              'Cannot query field "changeReason" on type "Magazine".',
              'Cannot query field "changedAt" on type "Magazine".',
            ].includes(error.message)
          : error.message === 'Unknown argument "authorId" on field "Query.publishedMagazines".')
    )
  );
}

type Props = {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ changed?: string | string[]; after?: string | string[]; author?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Magazine.index' });
  const { author, changed } = (await searchParams) ?? {};

  return {
    title: t(author ? 'byAuthor' : changed === '1' ? 'changed' : 'title'),
    alternates: {
      canonical: absolutePublicUrl('ko', '/magazines'),
      types: {
        'text/markdown': markdownSiblingUrl(locale, '/magazines'),
        [MAGAZINE_FEED_TYPE]: [{ url: MAGAZINE_FEED_URL, title: MAGAZINE_FEED_TITLE }],
      },
    },
    robots: locale === 'en' || author || changed === '1' ? NO_INDEX_ROBOTS : undefined,
  };
}

export default async function MagazineIndexPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Magazine.index' });
  const { after, author, changed } = (await searchParams) ?? {};
  if (Array.isArray(after)) throw new Error('Invalid magazine cursor');
  if (Array.isArray(author) || (author !== undefined && (!author.trim() || author.length > 50))) {
    throw new Error('Invalid magazine author');
  }
  const client = getClient({ static: true });
  const showChanges = !author && changed === '1';
  const authorQuery = author ? { author } : showChanges ? { changed: '1' } : {};
  const changes = showChanges
    ? await client
        .query({ query: changedMagazinesQuery, variables: { first: 24, after }, fetchPolicy: 'no-cache' })
        .catch(error => {
          if (isMissingFilter(error, true)) return null;
          throw error;
        })
    : undefined;
  const result =
    changes !== undefined
      ? changes
      : author
        ? await client
            .query({
              query: publishedMagazinesByAuthorQuery,
              variables: { author, first: 24, after },
              fetchPolicy: 'no-cache',
            })
            .catch(error => {
              if (isMissingFilter(error)) return null;
              throw error;
            })
        : await client.query({ query: publishedMagazinesQuery, variables: { first: 24, after } });
  if (result && !result.data) throw new Error('Missing published magazine list');

  const edges = result?.data?.publishedMagazines.edges ?? [];
  const pageInfo = result?.data?.publishedMagazines.pageInfo;
  const nextCursor = pageInfo?.hasNextPage ? pageInfo.endCursor : null;
  if (pageInfo?.hasNextPage && !nextCursor) throw new Error('Missing magazine cursor');

  return (
    <Layout>
      <ContentArea as="main" className="flex flex-col gap-6 py-8 sm:gap-8 sm:py-12">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 sm:text-3xl">
            {t(author ? 'byAuthor' : changed === '1' ? 'changed' : 'title')}
          </h1>
          {author || showChanges ? (
            <Link href="/magazines" className="text-sm font-semibold text-dark-700 underline underline-offset-4">
              {t('allMagazines')}
            </Link>
          ) : (
            <div className="flex flex-wrap gap-4">
              <Link
                href={{ pathname: '/magazines', query: { changed: '1' } }}
                className="text-sm font-semibold text-dark-700 underline underline-offset-4"
              >
                {t('changed')}
              </Link>
              <a href={MAGAZINE_FEED_PATH} className="text-sm font-semibold text-dark-700 underline underline-offset-4">
                {t('subscribeRss')}
              </a>
            </div>
          )}
        </div>
        {result === null ? (
          <p className="text-sm text-dark-700">{t(showChanges ? 'changesUnavailable' : 'authorUnavailable')}</p>
        ) : changes?.data?.publishedMagazines.edges.length ? (
          <ul className="divide-y divide-dark-150">
            {changes.data.publishedMagazines.edges.map(({ node }) => (
              <li key={node.id} className="py-4 break-words">
                <NextLink
                  href={publicPath(locale, magazineArticlePath(node.slug))}
                  className="text-lg font-bold text-dark-900 underline underline-offset-4"
                >
                  {node.title}
                </NextLink>
                <p className="mt-2 text-sm text-dark-700">
                  <time dateTime={node.changedAt ?? undefined}>{formatCalendarDate(node.changedAt, '', locale)}</time> ·{' '}
                  {node.changeReason}
                </p>
              </li>
            ))}
          </ul>
        ) : edges.length > 0 ? (
          <MagazineArticleGrid
            articles={edges.map(({ node: { slug, ...article } }) => ({
              ...article,
              href: publicPath(locale, magazineArticlePath(slug)),
            }))}
          />
        ) : (
          <div className="flex flex-col items-center gap-4 rounded-card-lg border border-dashed border-dark-200 bg-white px-6 py-12 text-center">
            <p className="text-base font-semibold text-dark-900">
              {t(after ? 'emptyPage' : showChanges ? 'emptyChanges' : 'empty')}
            </p>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold text-dark-700">
              <Link href="/" className="underline underline-offset-4">
                {t('home')}
              </Link>
              <Link href="/search/product" className="underline underline-offset-4">
                {t('search')}
              </Link>
            </div>
          </div>
        )}
        {result !== null && (after || nextCursor) && (
          <nav
            aria-label={t('pagination')}
            className="flex flex-wrap items-center justify-between gap-4 text-sm font-semibold"
          >
            {after && (
              <Link href={{ pathname: '/magazines', query: authorQuery }} className="underline underline-offset-4">
                {t('latest')}
              </Link>
            )}
            {nextCursor && (
              <Link
                href={{
                  pathname: '/magazines',
                  query: { after: nextCursor, ...authorQuery },
                }}
                className="underline underline-offset-4"
              >
                {t('next')}
              </Link>
            )}
          </nav>
        )}
      </ContentArea>
    </Layout>
  );
}
