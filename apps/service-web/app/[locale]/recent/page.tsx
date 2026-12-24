import { Breadcrumb, ChevronRight, ContentArea, focusRingClassName, PageHeading, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { captureException } from '@sentry/nextjs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { graphql } from '../../../../../libs/__generated__/gql';
import { Link } from '../../../i18n/navigation';
import { buildShareMetadata } from '../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale, publicPath } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RECENT_ARCHIVE_PAGE_SIZE, recentProductsForArchive } from './query';
import { RecentProductArchive } from './RecentProductArchive';

export const dynamic = 'force-dynamic';

const archiveQueryFields = new Set(['recentProductsPage']);

const releaseAvailabilityQuery = graphql(`
  query RecentFeatureReleasesOnRecentPage($locale: String!) {
    recentFeatureReleases(locale: $locale) {
      items {
        featureId
      }
    }
  }
`);

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'home.recent' });
  const title = t('title');
  const alternates = buildAlternates({ locale, pathname: '/recent' });
  return {
    title,
    alternates,
    ...buildShareMetadata({ locale, title, url: alternates.canonical }),
  };
}

export default async function RecentPage({ params }: Props) {
  const locale = normalizeLocale((await params).locale);
  const [t, common, releases, releaseCount, { data }] = await Promise.all([
    getTranslations({ locale, namespace: 'home.recent' }),
    getTranslations({ locale, namespace: 'Common' }),
    getTranslations({ locale, namespace: 'featureReleases' }),
    // An unreadable count keeps the link; the releases page has its own retry.
    getClient({ static: true })
      .query({ query: releaseAvailabilityQuery, variables: { locale }, fetchPolicy: 'no-cache' })
      .then(({ data }) => data?.recentFeatureReleases.items.length)
      .catch((error: unknown) => {
        captureException(error);
        return undefined;
      }),
    getClient({ static: true })
      .query({
        query: recentProductsForArchive,
        variables: { first: RECENT_ARCHIVE_PAGE_SIZE, locale },
        fetchPolicy: 'no-cache',
      })
      .catch((error: unknown) => {
        // Keep the original discovery destination available during a web-first rollout.
        if (getMissingGraphQLFields(error, 'Query', archiveQueryFields)) {
          redirect(publicPath(locale, '/search/product'));
        }
        throw error;
      }),
  ]);
  if (!data) throw new Error('Missing recent product page');

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading size="sm" title={t('title')} />
          {releaseCount !== 0 && (
            <Link
              href="/recent/releases"
              className={`${focusRingClassName} group -mr-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-muted-foreground transition-colors duration-200 ease-out hover:text-foreground motion-reduce:transition-none`}
            >
              {releases('title')}
              <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
            </Link>
          )}
        </div>
        <RecentProductArchive key={locale} locale={locale} initialPage={data.recentProductsPage} />
      </ContentArea>
    </Layout>
  );
}
