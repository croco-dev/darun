import { Breadcrumb, ContentArea, EmptyState, PageHeading, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../../libs/__generated__/gql';
import { Link } from '../../../../i18n/navigation';
import { linkButtonClassName } from '../../../../lib/linkButtonClassName';
import { buildShareMetadata } from '../../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { RefreshPageButton } from '../../RefreshPageButton';

export const dynamic = 'force-dynamic';

const releasesQuery = graphql(`
  query RecentFeatureReleasesForArchive($after: String, $locale: String!) {
    recentFeatureReleases(after: $after, locale: $locale) {
      nextCursor
      items {
        featureId
        featureName
        productName
        productSlug
        releasedOn
        summary
        sourceUrl
      }
    }
  }
`);

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'featureReleases' });
  const title = t('title');
  const alternates = buildAlternates({ locale, pathname: '/recent/releases' });
  return {
    title,
    alternates,
    ...buildShareMetadata({ locale, title, url: alternates.canonical }),
  };
}

export default async function FeatureReleasesPage({
  params,
  searchParams,
}: Props & { searchParams: Promise<{ after?: string | string[] }> }) {
  const { after } = await searchParams;
  const locale = normalizeLocale((await params).locale);
  const [t, archive, recent, common, result] = await Promise.all([
    getTranslations({ locale, namespace: 'featureReleases' }),
    getTranslations({ locale, namespace: 'recentArchive' }),
    getTranslations({ locale, namespace: 'home.recent' }),
    getTranslations({ locale, namespace: 'Common' }),
    getClient({ static: true })
      .query({
        query: releasesQuery,
        variables: { locale, after: typeof after === 'string' ? after : null },
        fetchPolicy: 'no-cache',
      })
      .catch(() => null),
  ]);
  const releases = result?.data?.recentFeatureReleases.items;
  const nextCursor = result?.data?.recentFeatureReleases.nextCursor;
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const weeks = Map.groupBy(releases ?? [], ({ releasedOn }) => {
    const monday = new Date(releasedOn);
    return monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  });
  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb
          locale={locale}
          items={[
            { label: common('home'), href: `/${locale}` },
            { label: recent('title'), href: `/${locale}/recent` },
            { label: t('title'), ariaCurrent: 'page' },
          ]}
        />
        <PageHeading size="sm" title={t('title')} />
        {!releases ? (
          <EmptyState
            tone="error"
            title={t('error')}
            action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
          />
        ) : releases.length === 0 ? (
          <EmptyState
            titleAs="p"
            title={t('empty')}
            action={
              <Link href="/recent" className={linkButtonClassName()}>
                {t('browseRecent')}
              </Link>
            }
          />
        ) : (
          [...weeks].map(([week, entries]) => (
            <section key={week} aria-labelledby={`week-${week}`}>
              <h2 id={`week-${week}`} className="text-lg font-bold text-foreground">
                {archive('weekOf', { date: dates.format(week) })}
              </h2>
              <ul className="divide-y divide-border">
                {entries.map(entry => (
                  <li key={entry.featureId} className="flex flex-col gap-2 py-5 sm:flex-row sm:gap-6">
                    <time dateTime={entry.releasedOn} className="shrink-0 text-sm text-muted-foreground sm:w-44">
                      {dates.format(new Date(entry.releasedOn))}
                    </time>
                    <div className="min-w-0 break-words">
                      <h3 className="font-semibold">
                        <Link
                          className="underline underline-offset-4"
                          href={`/products/${encodeURIComponent(entry.productSlug)}`}
                        >
                          {entry.productName}
                        </Link>{' '}
                        · {entry.featureName}
                      </h3>
                      <p className="mt-2 max-w-prose leading-relaxed">{entry.summary}</p>
                      <a
                        href={entry.sourceUrl}
                        className="inline-block py-2 text-sm font-medium underline underline-offset-4"
                        aria-label={`${entry.featureName} · ${t('source')}`}
                      >
                        {t('source')}
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        <div className="flex flex-wrap justify-center gap-6">
          {after && (
            <Link className="py-2 underline underline-offset-4" href="/recent/releases">
              {t('latest')}
            </Link>
          )}
          {nextCursor && (
            <Link
              className="py-2 underline underline-offset-4"
              href={{ pathname: '/recent/releases', query: { after: nextCursor } }}
            >
              {t('older')}
            </Link>
          )}
        </div>
      </ContentArea>
    </Layout>
  );
}
