import {
  Breadcrumb,
  cn,
  ContentArea,
  EmptyState,
  focusRingClassName,
  PageHeading,
  SectionHeader,
  pageFrameClassName,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { graphql } from '../../../../../../libs/__generated__/gql';
import type { HomeDiscoveryGoal, HomeDiscoveryResourceKind } from '../../../../../../libs/__generated__/graphql';
import { Link } from '../../../../i18n/navigation';
import { buildShareMetadata } from '../../../../lib/seo/metadata';
import { buildAlternates, magazineArticlePath, normalizeLocale } from '../../../../lib/seo/url';
import type { PublicLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { readGoalsWithResources } from '../../HomeSections';
import { RefreshPageButton } from '../../RefreshPageButton';
import { GoalNavigation, homeGoals, type GoalSlug } from '../GoalNavigation';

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
const detailLinkClass = cn(
  focusRingClassName,
  'inline-flex min-h-10 max-w-full items-center rounded-md font-semibold text-foreground underline underline-offset-4 wrap-anywhere pointer-fine:min-h-0'
);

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
  const title = t(`goals.${slug}`);
  const description = t('intro');
  const alternates = buildAlternates({ locale, pathname: `/goals/${slug}` });
  return {
    title,
    description,
    alternates,
    ...buildShareMetadata({ locale, title, description, url: alternates.canonical }),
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
      <EmptyState
        tone="error"
        title={t('failed')}
        action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
      />
    );
  }
  if (resources.length === 0) return <EmptyState titleAs="p" title={t('empty')} />;

  const groups: Partial<Record<HomeDiscoveryResourceKind, typeof resources>> = {};
  for (const resource of resources) (groups[resource.kind] ??= []).push(resource);

  return kinds.map(kind => {
    const items = groups[kind];
    return (
      <section key={kind} aria-label={t(`kind.${kind}.title`)} className="flex min-w-0 flex-col gap-4">
        <SectionHeader size="sm" title={t(`kind.${kind}.title`)} subtitle={t(`kind.${kind}.description`)} />
        {items ? (
          <ul className="grid min-w-0 gap-4 sm:grid-cols-2">
            {items.map(({ slug, title, reason }) => (
              <li
                key={slug}
                className="min-w-0 rounded-card-lg border border-border bg-background px-4 py-3 shadow-card"
              >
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
                <p className="text-sm leading-relaxed whitespace-pre-line wrap-anywhere text-muted-foreground">
                  {reason}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState size="inline" title={t('emptyKind')} />
        )}
      </section>
    );
  });
}

export default async function HomeGoalPage({ params }: Props) {
  const { locale: requestedLocale, goal } = await params;
  const selected = requireGoal(goal);
  const locale = normalizeLocale(requestedLocale);
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace: 'HomeGoals' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  const title = t(`goals.${selected.slug}`);

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <div className="flex flex-col gap-6">
          <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: title }]} />
          <PageHeading size="sm" title={title} subtitle={t('intro')} />
          <Suspense fallback={null}>
            <SiblingGoalNavigation current={selected.slug} locale={locale} />
          </Suspense>
        </div>
        <Suspense
          key={`${locale}/${selected.slug}`}
          fallback={
            <p role="status" className="text-sm text-muted-foreground">
              {t('loading')}
            </p>
          }
        >
          <GoalResources goal={selected.goal} locale={locale} />
        </Suspense>
      </ContentArea>
    </Layout>
  );
}

// Sibling goals without resources stay unlinked as on the home page; the open goal keeps its place.
async function SiblingGoalNavigation({ current, locale }: { current: GoalSlug; locale: PublicLocale }) {
  const linked = await readGoalsWithResources(locale).catch(() => homeGoals.map(({ slug }) => slug));
  const goals = homeGoals.map(({ slug }) => slug).filter(slug => slug === current || linked.includes(slug));
  return <GoalNavigation current={current} goals={goals} />;
}
