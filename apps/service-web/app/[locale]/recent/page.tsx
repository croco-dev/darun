import { Breadcrumb, ContentArea, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Link } from '../../../i18n/navigation';
import { buildAlternates, normalizeLocale, publicPath } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RECENT_ARCHIVE_PAGE_SIZE, recentProductsForArchive } from './query';
import { RecentProductArchive } from './RecentProductArchive';

export const dynamic = 'force-dynamic';

const archiveQueryFields = new Set(['recentProductsPage']);

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'home.recent' });
  return { title: t('title'), alternates: buildAlternates({ locale, pathname: '/recent' }) };
}

export default async function RecentPage({ params }: Props) {
  const locale = normalizeLocale((await params).locale);
  const [t, common, releases, { data }] = await Promise.all([
    getTranslations({ locale, namespace: 'home.recent' }),
    getTranslations({ locale, namespace: 'Common' }),
    getTranslations({ locale, namespace: 'featureReleases' }),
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
      <ContentArea as="main" className="flex flex-col gap-8 py-8 sm:py-12">
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading size="sm" title={t('title')} />
          <Link href="/recent/releases" className="py-2 font-medium underline underline-offset-4">
            {releases('title')}
          </Link>
        </div>
        <RecentProductArchive key={locale} locale={locale} initialPage={data.recentProductsPage} />
      </ContentArea>
    </Layout>
  );
}
