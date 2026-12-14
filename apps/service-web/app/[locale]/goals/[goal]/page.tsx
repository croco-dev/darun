import { ContentArea, EmptyState } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { graphql } from '../../../../../../libs/__generated__/gql';
import type { HomeDiscoveryGoal, HomeDiscoveryResourceKind } from '../../../../../../libs/__generated__/graphql';
import { Link } from '../../../../i18n/navigation';
import { buildAlternates, magazineArticlePath, normalizeLocale } from '../../../../lib/seo/url';
import type { PublicLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { RefreshPageButton } from '../../RefreshPageButton';
import { GoalNavigation, homeGoals } from '../GoalNavigation';

const publicResourcesQuery = graphql(`
  query PublicHomeGoalResourcesOnGoalPage($goal: HomeDiscoveryGoal!, $locale: String!) {
    publicHomeGoalResources(goal: $goal, locale: $locale) {
      kind
      slug
      title
      reason
    }
  }
`);

const kinds = ['SERVICE', 'MAGAZINE', 'VISUAL_GUIDE'] as const;
const detailLinkClass =
  'inline-flex min-h-11 max-w-full items-center rounded-md font-semibold text-dark-900 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-dark-700 wrap-anywhere';

type Props = { params: Promise<{ locale: string; goal: string }> };

function requireGoal(slug: string) {
  const selected = homeGoals.find(goal => goal.slug === slug);
  if (!selected) notFound();
  return selected;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: requestedLocale, goal } = await params;
  const { slug } = requireGoal(goal);
  const locale = normalizeLocale(requestedLocale);
  const t = await getTranslations({ locale, namespace: 'HomeGoals' });
  return {
    title: t(`goals.${slug}`),
    description: t('intro'),
    alternates: buildAlternates({ locale, pathname: `/goals/${slug}` }),
  };
}

async function GoalResources({ goal, locale }: { goal: HomeDiscoveryGoal; locale: PublicLocale }) {
  const [t, { data, error }] = await Promise.all([
    getTranslations({ locale, namespace: 'HomeGoals' }),
    getClient({ static: true }).query({
      query: publicResourcesQuery,
      variables: { goal, locale },
      fetchPolicy: 'no-cache',
      errorPolicy: 'all',
      context: { fetchOptions: { cache: 'no-store' } },
    }),
  ]);
  const resources = error ? undefined : data?.publicHomeGoalResources;
  if (!resources) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-dark-700">
        <p role="status">{t('failed')}</p>
        <RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />
      </div>
    );
  }
  if (resources.length === 0) return <EmptyState titleAs="p" title={t('empty')} />;

  const groups: Partial<Record<HomeDiscoveryResourceKind, typeof resources>> = {};
  for (const resource of resources) (groups[resource.kind] ??= []).push(resource);

  return kinds.map(kind => {
    const items = groups[kind];
    return (
      <section key={kind} aria-labelledby={`goal-resources-${kind}`} className="flex min-w-0 flex-col gap-4">
        <header className="space-y-1">
          <h2 id={`goal-resources-${kind}`} className="text-xl font-bold text-dark-900">
            {t(`kind.${kind}.title`)}
          </h2>
          <p className="max-w-prose text-sm text-dark-700">{t(`kind.${kind}.description`)}</p>
        </header>
        {items ? (
          <ul className="grid min-w-0 gap-4 sm:grid-cols-2">
            {items.map(({ slug, title, reason }) => (
              <li key={slug} className="min-w-0 rounded-xl border border-dark-150 px-4 py-3">
                <h3>
                  {kind === 'VISUAL_GUIDE' ? (
                    <a href={`https://visual.darun.io/guides/${encodeURIComponent(slug)}`} className={detailLinkClass}>
                      {title}
                    </a>
                  ) : (
                    <Link
                      href={kind === 'SERVICE' ? `/products/${encodeURIComponent(slug)}` : magazineArticlePath(slug)}
                      prefetch={false}
                      className={detailLinkClass}
                    >
                      {title}
                    </Link>
                  )}
                </h3>
                <p className="text-sm leading-relaxed text-dark-700 wrap-anywhere whitespace-pre-line">{reason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-dark-700">{t('emptyKind')}</p>
        )}
      </section>
    );
  });
}

export default async function HomeGoalPage({ params }: Props) {
  const { locale: requestedLocale, goal } = await params;
  const selected = requireGoal(goal);
  const locale = normalizeLocale(requestedLocale);
  const t = await getTranslations({ locale, namespace: 'HomeGoals' });

  return (
    <Layout>
      <ContentArea as="main" className="flex flex-col gap-8 py-8 sm:py-12">
        <header className="space-y-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 sm:text-3xl">
              {t(`goals.${selected.slug}`)}
            </h1>
            <p className="max-w-prose text-dark-700">{t('intro')}</p>
          </div>
          <GoalNavigation current={selected.slug} />
        </header>
        <Suspense key={`${locale}/${selected.slug}`} fallback={<p role="status">{t('loading')}</p>}>
          <GoalResources goal={selected.goal} locale={locale} />
        </Suspense>
      </ContentArea>
    </Layout>
  );
}
