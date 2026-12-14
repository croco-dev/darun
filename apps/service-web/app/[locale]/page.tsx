import { gql } from '@apollo/client';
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
import { Layout } from '@darun/ui-layout';
import { captureException } from '@sentry/nextjs';
import { ResumeDiscovery } from '../ResumeDiscovery';

import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Link } from '../../i18n/navigation';
import { JsonLd } from '../../lib/seo/json-ld';
import { buildHomePageMetadata, getSiteName } from '../../lib/seo/metadata';
import { normalizeLocale } from '../../lib/seo/url';
import { getClient } from '../getServerClient';
import { GoalNavigation } from './goals/GoalNavigation';

const productsCountQuery = gql`
  query ProductsCountOnHomePage {
    productsCount
  }
`;

async function HomeHeroHeadline({
  locale,
  fallback,
}: {
  locale: ReturnType<typeof normalizeLocale>;
  fallback: string;
}) {
  const { data, error } = await getClient({ static: true }).query<{ productsCount: number }>({
    query: productsCountQuery,
    errorPolicy: 'all',
  });

  if (error) {
    captureException(error);
    return fallback;
  }
  if (data?.productsCount == null) return fallback;

  const t = await getTranslations({ locale, namespace: 'Main.hero' });
  return t('headline', { count: data.productsCount });
}

export const dynamic = 'force-dynamic';

const homeDiscoveryLinkClass =
  'inline-flex min-h-11 items-center rounded-lg border border-dark-150 px-4 py-2 text-sm font-semibold text-dark-900 hover:bg-surface-50 focus-visible:ring-2 focus-visible:ring-dark-700';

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

const whatIsDarunFeatures = [
  {
    titleKo: '서비스 탐색과 나란한 비교',
    titleEn: 'Discovery and comparison',
    descKo:
      '업무와 프로젝트에 쓰는 소프트웨어, 웹 서비스, 생산성 도구를 카테고리별로 정리합니다. 랭킹은 사용자 추천 수와 등록 시점을 반영하고, 두 서비스를 골라 같은 항목으로 비교할 수 있습니다.',
    descEn:
      'Software, web services, and productivity tools are organized by category. Rankings reflect user recommendations and listing date, and any two services can be compared on the same fields.',
  },
  {
    titleKo: '상세 정보와 대안',
    titleEn: 'Details and alternatives',
    descKo:
      '서비스마다 핵심 기능, 태그, 운영사 정보와 함께 고려할 대안 서비스를 보여 줍니다. 추천 이유와 차이점이 등록된 대안은 그 내용을 함께 보여 줍니다.',
    descEn:
      'Each service lists its key features, tags, operating company, and alternatives worth considering, with the reason and the difference noted where they have been added.',
  },
  {
    titleKo: '공식 링크와 최신성',
    titleEn: 'Official links and freshness',
    descKo:
      '기능과 요금제는 수시로 바뀌므로 각 페이지에 공식 서비스 링크를 둡니다. 결정 전에는 공식 출처에서 최신 정보를 확인하세요. 다른(darun)은 광고성 조작 없이 객관적인 탐색을 지원합니다.',
    descEn:
      'Features and pricing change often, so every page links to the official service. Check the latest details at the source before deciding. Darun supports objective discovery without paid manipulation.',
  },
];

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const isKo = currentLocale === 'ko';
  const [t, actions, featureDiscovery, workExamples, fileFormats, homeGoals] = await Promise.all([
    getTranslations({ locale: currentLocale, namespace: 'Main.hero' }),
    getTranslations({ locale: currentLocale, namespace: 'ActionDiscovery' }),
    getTranslations({ locale: currentLocale, namespace: 'FeatureDiscovery' }),
    getTranslations({ locale: currentLocale, namespace: 'WorkExamples' }),
    getTranslations({ locale: currentLocale, namespace: 'FileFormats' }),
    getTranslations({ locale: currentLocale, namespace: 'HomeGoals' }),
  ]);
  const fallbackHeadline = t('headlineWithoutCount');

  return (
    <Layout>
      <JsonLd data={getWebSiteJsonLd(currentLocale)} />
      <main data-testid="home-page" className="flex flex-col">
        <MainHeroBanner
          headline={
            <Suspense fallback={fallbackHeadline}>
              <HomeHeroHeadline locale={currentLocale} fallback={fallbackHeadline} />
            </Suspense>
          }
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
        <SectionWrapper background="white" spacing="sm">
          <div className="flex flex-wrap gap-2">
            <Link href="/feature-discovery" prefetch={false} className={homeDiscoveryLinkClass}>
              {featureDiscovery('title')}
            </Link>
            <Link href="/work-examples" prefetch={false} className={homeDiscoveryLinkClass}>
              {workExamples('title')}
            </Link>
            <Link href="/file-formats" prefetch={false} className={homeDiscoveryLinkClass}>
              {fileFormats('title')}
            </Link>
            <nav aria-label={actions('title')} className="flex flex-wrap gap-2">
              {(['documentation', 'download'] as const).map(role => (
                <Link
                  key={role}
                  href={{ pathname: '/actions', query: { role } }}
                  prefetch={false}
                  className={homeDiscoveryLinkClass}
                >
                  {actions(role)}
                </Link>
              ))}
            </nav>
          </div>
        </SectionWrapper>
        <ResumeDiscovery />
        <Suspense fallback={<TrendingProductSkeleton />}>
          <TrendingProductSection />
        </Suspense>
        <Suspense fallback={<RecentProductSkeleton />}>
          <RecentProductSection />
        </Suspense>
        <SectionWrapper background="white" spacing="md" className="border-t border-border">
          <div className="flex flex-col gap-6">
            <SectionHeader title={isKo ? '다른(darun)은 어떤 서비스인가요?' : 'What is Darun?'} />
            <div
              role="region"
              aria-label={isKo ? '다른(darun) 주요 특징' : 'Darun key features'}
              className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-3"
            >
              {whatIsDarunFeatures.map(item => (
                <div key={item.titleEn} className="flex flex-col gap-2">
                  <h3 className="text-base font-semibold tracking-tight text-foreground [word-break:keep-all]">
                    {isKo ? item.titleKo : item.titleEn}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground [word-break:keep-all]">
                    {isKo ? item.descKo : item.descEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </SectionWrapper>
      </main>
    </Layout>
  );
}
