import {
  CategoryNavigationSection,
  CategoryNavigationSkeleton,
  MainHeroBanner,
  RecentProductSection,
  RecentProductSkeleton,
  TrendingProductSection,
  TrendingProductSkeleton,
} from '@darun/products-shell';
import { SectionHeader, SectionWrapper } from '@darun/ui';
import { Layout, SearchForm } from '@darun/ui-layout';
import { ResumeDiscovery } from '../ResumeDiscovery';

import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { JsonLd } from '../../lib/seo/json-ld';
import { buildHomePageMetadata, getSiteName } from '../../lib/seo/metadata';
import { normalizeLocale } from '../../lib/seo/url';
import { GoalNavigation } from './goals/GoalNavigation';
import { HomeDiscoveryLinks, HomeHeroHeadline, HomeMagazineSection } from './HomeSections';

export const dynamic = 'force-dynamic';

type HomePageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  return buildHomePageMetadata(normalizeLocale(locale));
}

function getWebSiteJsonLd(locale: 'ko' | 'en') {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': 'https://www.darun.io/#website',
    url: 'https://www.darun.io/',
    name: getSiteName(locale),
    alternateName: ['darun', 'darun.io', '다른'],
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `https://www.darun.io/${locale}/search/product?query={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const [t, homeGoals] = await Promise.all([
    getTranslations({ locale: currentLocale, namespace: 'Main.hero' }),
    getTranslations({ locale: currentLocale, namespace: 'HomeGoals' }),
  ]);
  const fallbackHeadline = t('headlineWithoutCount');

  return (
    <Layout hideHeaderSearch>
      <JsonLd data={getWebSiteJsonLd(currentLocale)} />
      <main data-testid="home-page" className="flex flex-col">
        <MainHeroBanner
          headline={
            <Suspense fallback={fallbackHeadline}>
              <HomeHeroHeadline locale={currentLocale} fallback={fallbackHeadline} />
            </Suspense>
          }
          search={<SearchForm />}
        />
        <SectionWrapper background="white" spacing="sm">
          <div className="flex flex-col gap-3">
            <SectionHeader title={homeGoals('title')} />
            <GoalNavigation />
          </div>
        </SectionWrapper>
        <Suspense fallback={<CategoryNavigationSkeleton />}>
          <CategoryNavigationSection />
        </Suspense>
        <Suspense fallback={null}>
          <HomeDiscoveryLinks locale={currentLocale} />
        </Suspense>
        <ResumeDiscovery />
        <Suspense fallback={<TrendingProductSkeleton />}>
          <TrendingProductSection />
        </Suspense>
        <Suspense fallback={<RecentProductSkeleton />}>
          <RecentProductSection />
        </Suspense>
        <Suspense fallback={null}>
          <HomeMagazineSection locale={currentLocale} />
        </Suspense>
      </main>
    </Layout>
  );
}
