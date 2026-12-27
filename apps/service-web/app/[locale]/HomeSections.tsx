import { gql } from '@apollo/client';
import { MagazineFeatureSection } from '@darun/magazines-shell';
import { SectionHeader, SectionWrapper } from '@darun/ui';
import { captureException } from '@sentry/nextjs';
import { getTranslations } from 'next-intl/server';
import { unstable_cache } from 'next/cache';
import { Link } from '../../i18n/navigation';
import { linkButtonClassName } from '../../lib/linkButtonClassName';
import { magazineArticlePath, normalizeLocale, publicPath } from '../../lib/seo/url';
import { getClient } from '../getServerClient';
import { freeExportQuery } from './feature-discovery/query';
import { GoalNavigation, homeGoals, type GoalSlug } from './goals/GoalNavigation';
import { publishedMagazinesQuery } from './magazines/query';
import { homeDiscoveryDestinations } from './query';

type Locale = ReturnType<typeof normalizeLocale>;

// Every home request reads the same public data, so the API is asked at most once per window for each key.
const HOME_PUBLIC_DATA_REVALIDATE_SECONDS = 600;

// A failed read throws, so Next keeps the previous entry (or nothing) instead of caching the failure.
// It is reported here because a failed background revalidation never reaches the caller.
function cacheHomePublicRead<Args extends unknown[], Data>(key: string, read: (...args: Args) => Promise<Data>) {
  const reportedRead = async (...args: Args) => {
    try {
      return await read(...args);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };
  const cachedRead = unstable_cache(reportedRead, [key], { revalidate: HOME_PUBLIC_DATA_REVALIDATE_SECONDS });
  // `next dev` keeps these entries too, so a local data change would stay hidden for the whole window.
  return (...args: Args) => (process.env.NODE_ENV === 'development' ? reportedRead(...args) : cachedRead(...args));
}

const actionRoles = ['documentation', 'download'] as const;

// Counts are read inside the cached read, so a malformed response fails like an unreadable one and shows every entry.
const readDiscoveryDestinations = cacheHomePublicRead('home-discovery-destinations', async (locale: Locale) => {
  const { data } = await getClient({ static: true }).query({
    query: homeDiscoveryDestinations,
    variables: { locale },
    fetchPolicy: 'no-cache',
  });
  if (!data) throw new Error('Missing home discovery destinations');
  return {
    hasFeatures: data.publicFeatureCriteria.length > 0,
    actionRoles: actionRoles.filter(role => data[role].links.length > 0),
    // The work examples page opens on roadmaps, so the link opens the guide list when only guides are public.
    workExampleType:
      data.roadmapExamples.length > 0
        ? ('roadmap' as const)
        : data.guideExamples.length > 0
          ? ('contribution-guide' as const)
          : null,
  };
});

// Read apart from the counts above, so a failure here never discards them.
const readHasFreeExport = cacheHomePublicRead('home-has-free-export', async () => {
  const { data } = await getClient({ static: true }).query({ query: freeExportQuery, fetchPolicy: 'no-cache' });
  if (!data) throw new Error('Missing home free export list');
  return data.productsWithFreeExport.products.length > 0;
});

const readHomeMagazines = cacheHomePublicRead('home-published-magazines', async () => {
  const { data } = await getClient({ static: true }).query({
    query: publishedMagazinesQuery,
    variables: { first: 3 },
  });
  if (!data) throw new Error('Missing home magazines');
  return data.publishedMagazines.edges;
});

const goalResourcesQuery = gql`
  query PublicHomeGoalResourceSlugsOnHomePage($goal: HomeDiscoveryGoal!, $locale: String!) {
    publicHomeGoalResources(goal: $goal, locale: $locale) {
      slug
    }
  }
`;

// A goal without picked resources would open an empty page, so only goals with at least one are linked.
export const readGoalsWithResources = cacheHomePublicRead('home-goals-with-resources', async (locale: Locale) => {
  const client = getClient({ static: true });
  const shown = await Promise.all(
    homeGoals.map(async ({ slug, goal }) => {
      const { data } = await client.query<{ publicHomeGoalResources: { slug: string }[] }>({
        query: goalResourcesQuery,
        variables: { goal, locale },
        fetchPolicy: 'no-cache',
      });
      if (!data) throw new Error(`Missing home goal resources for ${slug}`);
      return data.publicHomeGoalResources.length > 0 ? slug : null;
    })
  );
  return shown.filter((slug): slug is GoalSlug => slug !== null);
});

// Every goal stays linked when the counts cannot be read; each goal page has its own retry.
export async function HomeGoalSection({ locale }: { locale: Locale }) {
  const [goals, t] = await Promise.all([
    readGoalsWithResources(locale).catch(() => homeGoals.map(({ slug }) => slug)),
    getTranslations({ locale, namespace: 'HomeGoals' }),
  ]);
  if (goals.length === 0) return null;

  return (
    <SectionWrapper background="white" spacing="sm">
      <div className="flex flex-col gap-3">
        <SectionHeader title={t('title')} />
        <GoalNavigation goals={goals} />
      </div>
    </SectionWrapper>
  );
}

const productsCountQuery = gql`
  query ProductsCountOnHomePage {
    productsCount
  }
`;

const readProductsCount = cacheHomePublicRead('home-products-count', async () => {
  const { data, error } = await getClient({ static: true }).query<{ productsCount: number | null }>({
    query: productsCountQuery,
    errorPolicy: 'all',
    fetchPolicy: 'no-cache',
  });
  if (error) throw error;
  if (data?.productsCount == null) throw new Error('Missing home products count');
  return data.productsCount;
});

// The headline keeps its count-free wording whenever the count cannot be read.
export async function HomeHeroHeadline({ locale, fallback }: { locale: Locale; fallback: string }) {
  const count = await readProductsCount().catch(() => null);
  if (count === null) return fallback;
  const t = await getTranslations({ locale, namespace: 'Main.hero' });
  return t('headline', { count });
}

// Entry points stay visible when their counts cannot be read; each destination has its own retry.
export async function HomeDiscoveryLinks({ locale }: { locale: Locale }) {
  const [destinations, actions, featureDiscovery, workExamples, fileFormats, home] = await Promise.all([
    readDiscoveryDestinations(locale).catch(() => undefined),
    getTranslations({ locale, namespace: 'ActionDiscovery' }),
    getTranslations({ locale, namespace: 'FeatureDiscovery' }),
    getTranslations({ locale, namespace: 'WorkExamples' }),
    getTranslations({ locale, namespace: 'FileFormats' }),
    getTranslations({ locale, namespace: 'home.category' }),
  ]);
  // Without a public criterion, the feature discovery page opens on the free export list.
  const showFeatures = !destinations || destinations.hasFeatures || (await readHasFreeExport().catch(() => true));
  const shownActionRoles = destinations?.actionRoles ?? actionRoles;
  const workExampleType = destinations ? destinations.workExampleType : 'roadmap';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-1 text-sm text-muted-foreground">{home('otherWays')}</p>
      {showFeatures && (
        <Link href="/feature-discovery" prefetch={false} className={linkButtonClassName()}>
          {featureDiscovery('title')}
        </Link>
      )}
      {workExampleType && (
        <Link
          href={
            workExampleType === 'roadmap'
              ? '/work-examples'
              : { pathname: '/work-examples', query: { type: workExampleType } }
          }
          prefetch={false}
          className={linkButtonClassName()}
        >
          {workExamples('title')}
        </Link>
      )}
      {/* A search form, not a list: there is nothing to count before the visitor types an extension. */}
      <Link href="/file-formats" prefetch={false} className={linkButtonClassName()}>
        {fileFormats('title')}
      </Link>
      {shownActionRoles.length > 0 && (
        <nav aria-label={actions('title')} className="flex flex-wrap gap-2">
          {shownActionRoles.map(role => (
            <Link
              key={role}
              href={{ pathname: '/actions', query: { role } }}
              prefetch={false}
              className={linkButtonClassName()}
            >
              {actions(role)}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export async function HomeMagazineSection({ locale }: { locale: Locale }) {
  const edges = await readHomeMagazines().catch(() => undefined);
  if (!edges) return null;
  const articles = edges.map(({ node: { slug, ...article } }) => ({
    ...article,
    href: publicPath(locale, magazineArticlePath(slug)),
  }));
  return <MagazineFeatureSection articles={articles} />;
}
