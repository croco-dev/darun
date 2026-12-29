import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { formatMagazineDate, MagazineArticleGrid } from '@darun/magazines-shell';
import {
  Breadcrumb,
  Button,
  cn,
  ContentArea,
  EmptyState,
  focusRingClassName,
  PageHeading,
  pageFrameClassName,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import NextLink from 'next/link';
import { notFound } from 'next/navigation';
import { graphql } from '../../../../../libs/__generated__/gql';
import { Link } from '../../../i18n/navigation';
import {
  MAGAZINE_FEED_PATH,
  MAGAZINE_FEED_TITLE,
  MAGAZINE_FEED_TYPE,
  MAGAZINE_FEED_URL,
} from '../../../lib/magazines/rss';
import { NO_INDEX_ROBOTS } from '../../../lib/seo/indexability';
import { buildShareMetadata, listPageTitle, SITE_COPY } from '../../../lib/seo/metadata';
import {
  absolutePublicUrl,
  magazineArticlePath,
  markdownSiblingUrl,
  normalizeLocale,
  publicPath,
} from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { publishedMagazinesByAuthorQuery, publishedMagazinesQuery } from './query';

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

function isRejectedCursor(error: unknown) {
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some(({ extensions }) => extensions?.code === 'pagination/invalid-cursor')
  );
}

function readListFailure(error: unknown, changed = false): 'expired' | 'unavailable' {
  if (isRejectedCursor(error)) return 'expired';
  if (isMissingFilter(error, changed)) return 'unavailable';
  throw error;
}

function magazinesHref(query: Record<string, string | null | undefined>) {
  const search = new URLSearchParams(
    Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  ).toString();
  return search ? `/magazines?${search}` : '/magazines';
}

type Props = {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{
    changed?: string | string[];
    after?: string | string[];
    author?: string | string[];
    usage?: string | string[];
  }>;
};

type Filters = { changed?: string; after?: string; author?: string; usage?: string };

// Hand-edited and shared links can repeat a filter or leave it empty; only its first value counts.
function readFilters(searchParams: Awaited<Props['searchParams']> = {}): Filters {
  const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  return {
    changed: first(searchParams.changed),
    after: first(searchParams.after),
    author: first(searchParams.author),
    usage: first(searchParams.usage),
  };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Magazine.index' });
  const { author, changed, usage } = readFilters(await searchParams);
  const name = t(author ? 'byAuthor' : changed === '1' ? 'changed' : usage === '1' ? 'usageReviews' : 'title');
  const title = listPageTitle(name, locale);
  const description = SITE_COPY[locale].magazinesDescription;
  const canonical = absolutePublicUrl('ko', '/magazines');

  return {
    title,
    description,
    ...buildShareMetadata({ locale, title, description, url: canonical }),
    alternates: {
      canonical,
      types: {
        'text/markdown': markdownSiblingUrl(locale, '/magazines'),
        [MAGAZINE_FEED_TYPE]: [{ url: MAGAZINE_FEED_URL, title: MAGAZINE_FEED_TITLE }],
      },
    },
    robots: locale === 'en' || author || changed === '1' || usage === '1' ? NO_INDEX_ROBOTS : undefined,
  };
}

export default async function MagazineIndexPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Magazine.index' });
  const common = await getTranslations({ locale, namespace: 'Common' });
  const { after, author, changed, usage } = readFilters(await searchParams);
  if (author && author.length > 50) notFound();
  const client = getClient({ static: true });
  const showChanges = !author && changed === '1';
  const usageOnly = !author && !showChanges && usage === '1';
  const filterQuery = author ? { author } : showChanges ? { changed: '1' } : usageOnly ? { usage: '1' } : {};
  const changesResult = showChanges
    ? await client
        .query({ query: changedMagazinesQuery, variables: { first: 24, after }, fetchPolicy: 'no-cache' })
        .catch(error => readListFailure(error, true))
    : undefined;
  const listResult =
    changesResult !== undefined
      ? changesResult
      : author
        ? await client
            .query({
              query: publishedMagazinesByAuthorQuery,
              variables: { author, first: 24, after },
              fetchPolicy: 'no-cache',
            })
            .catch(error => readListFailure(error))
        : await client
            .query({
              query: publishedMagazinesQuery,
              variables: { first: 24, after, ...(usageOnly && { usageOnly }) },
            })
            .catch(error => readListFailure(error));
  const changes = typeof changesResult === 'string' ? null : changesResult;
  const result = typeof listResult === 'string' ? null : listResult;
  if (result && !result.data) throw new Error('Missing published magazine list');

  const edges = result?.data?.publishedMagazines.edges ?? [];
  const pageInfo = result?.data?.publishedMagazines.pageInfo;
  const nextCursor = pageInfo?.hasNextPage ? pageInfo.endCursor : null;
  if (pageInfo?.hasNextPage && !nextCursor) throw new Error('Missing magazine cursor');

  const heading = t(author ? 'byAuthor' : showChanges ? 'changed' : usageOnly ? 'usageReviews' : 'title');
  const filtered = Boolean(author || showChanges || usageOnly);
  const hasArticles = Boolean(changes?.data?.publishedMagazines.edges.length) || edges.length > 0;
  const headingAction = filtered ? (
    <Button as={Link} href="/magazines" variant="text" color="secondary" size="sm">
      {t('allMagazines')}
    </Button>
  ) : hasArticles ? (
    // Filters and the feed only help once there is something to read.
    <div className="flex flex-wrap items-center gap-1">
      <Button as={Link} href={magazinesHref({ usage: '1' })} variant="text" color="secondary" size="sm">
        {t('usageReviews')}
      </Button>
      <Button as={Link} href={magazinesHref({ changed: '1' })} variant="text" color="secondary" size="sm">
        {t('changed')}
      </Button>
      <Button as="a" href={MAGAZINE_FEED_PATH} variant="text" color="secondary" size="sm">
        {t('subscribeRss')}
      </Button>
    </div>
  ) : undefined;

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb
          locale={locale}
          items={[
            { label: common('home'), href: `/${locale}` },
            ...(filtered ? [{ label: t('title'), href: `/${locale}/magazines` }] : []),
            { label: heading },
          ]}
        />
        <PageHeading size="sm" title={heading} moreLink={headingAction} />
        {listResult === 'expired' ? (
          <EmptyState
            titleAs="p"
            title={t('expiredPage')}
            action={
              <Button as={Link} href={magazinesHref(filterQuery)} variant="shadow" color="secondary">
                {t('latest')}
              </Button>
            }
          />
        ) : result === null ? (
          <EmptyState size="inline" title={t(showChanges ? 'changesUnavailable' : 'authorUnavailable')} />
        ) : changes?.data?.publishedMagazines.edges.length ? (
          <ul className="divide-y divide-border">
            {changes.data.publishedMagazines.edges.map(({ node }) => (
              <li key={node.id} className="flex flex-col gap-1.5 py-4 break-keep wrap-anywhere">
                <NextLink
                  href={publicPath(locale, magazineArticlePath(node.slug))}
                  className={cn(
                    'w-fit rounded-md text-lg font-semibold text-foreground hover:underline hover:underline-offset-4',
                    focusRingClassName
                  )}
                >
                  {node.title}
                </NextLink>
                <p className="text-sm text-muted-foreground">
                  <time dateTime={node.changedAt ?? undefined}>{formatMagazineDate(node.changedAt, locale)}</time> ·{' '}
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
              usageWork:
                'usageRecord' in article && article.usageRecord
                  ? t('usageWork', { work: article.usageRecord.work })
                  : undefined,
            }))}
          />
        ) : (
          <EmptyState
            titleAs="p"
            title={t(after ? 'emptyPage' : showChanges ? 'emptyChanges' : usageOnly ? 'emptyUsage' : 'empty')}
            action={
              // A later empty page already links back to the latest articles below.
              !after && (
                <Button as={Link} href={filtered ? '/magazines' : '/ranking'} variant="shadow" color="secondary">
                  {t(filtered ? 'allMagazines' : 'ranking')}
                </Button>
              )
            }
          />
        )}
        {result !== null && (after || nextCursor) && (
          <nav aria-label={t('pagination')} className="flex flex-wrap items-center justify-between gap-3">
            {after ? (
              <Button as={Link} href={magazinesHref(filterQuery)} variant="shadow" color="secondary">
                {t('latest')}
              </Button>
            ) : (
              <span />
            )}
            {nextCursor && (
              <Button
                as={Link}
                href={magazinesHref({ after: nextCursor, ...filterQuery })}
                variant="shadow"
                color="secondary"
              >
                {t('next')}
              </Button>
            )}
          </nav>
        )}
      </ContentArea>
    </Layout>
  );
}
