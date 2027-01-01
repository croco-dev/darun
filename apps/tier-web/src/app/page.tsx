import { inputClassName, textLinkClassName } from '@/components/styles';
import { TierTabs } from '@/components/TierTabs';
import { supabase } from '@/lib/supabase';
import { getTierDescription, getTierLabel, TIER_CRITERIA_URL } from '@/utils/tier';
import { ContentArea, ExternalLink, PageHeading, Search } from '@darun/ui';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Form from 'next/form';
import { type AppListItem, type AppsCursor, fetchAppsPage, fetchTierCounts, type TierCounts } from './apps/app-list';
import { APPS_SEARCH_PARAM } from './apps/search-param';
import { DEFAULT_HOME_TIER, normalizeHomeTier } from './home-app-list';
import HomeAppsClient from './HomeAppsClient';
import { buildShareMetadata } from './share-metadata';

interface HomePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ searchParams }: HomePageProps): Promise<Metadata> {
  const tier = normalizeHomeTier((await searchParams).tier);
  if (tier === DEFAULT_HOME_TIER) {
    return {
      title: 'iOS 26 Liquid Glass 대응 앱 랭킹',
      description:
        '다른티어에 등록된 iOS 앱의 Liquid Glass 대응 분류를 확인하세요. 티어는 Croco 팀의 분류 기준에 따른 참고 정보입니다.',
      alternates: { canonical: '/' },
      ...buildShareMetadata({
        title: '다른티어 - iOS 26 Liquid Glass 대응 앱 분류',
        description: 'iOS 26 Liquid Glass를 대응하는 앱들을 티어별로 확인하세요. Croco 팀이 직접 분류합니다.',
        path: '/',
      }),
    };
  }

  const path = `/?tier=${tier}`;
  const title = `${getTierLabel(tier)} - iOS 26 Liquid Glass 대응 앱`;
  const description = `${getTierDescription(tier)} 티어는 Croco 팀의 분류 기준에 따른 참고 정보입니다.`;
  return { title, description, alternates: { canonical: path }, ...buildShareMetadata({ title, description, path }) };
}

export const revalidate = 3600;

const getTierCounts = unstable_cache(() => fetchTierCounts(supabase), ['tier-ranking-counts'], { revalidate: 3600 });

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolvedSearchParams = await searchParams;
  const tier = normalizeHomeTier(resolvedSearchParams.tier);
  let initialApps: AppListItem[] = [];
  let initialTotalCount = 0;
  let initialNextCursor: AppsCursor | null = null;
  let initialError = false;
  const countsRequest = getTierCounts().catch((error: unknown): TierCounts | null => {
    console.error('Error counting tiers:', error);
    return null;
  });

  try {
    const firstPage = await fetchAppsPage(supabase, { tier });

    initialApps = firstPage.apps;
    initialTotalCount = firstPage.totalCount ?? 0;
    initialNextCursor = firstPage.nextCursor;
  } catch (error) {
    console.error('Error fetching apps:', error);
    initialError = true;
  }
  const counts = await countsRequest;

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://tier.darun.io';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: '다른티어',
    description: 'iOS 26 Liquid Glass를 대응하는 앱들을 티어별로 분류하는 서비스',
    url: siteUrl,
    publisher: {
      '@type': 'Organization',
      name: 'Croco 팀',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <ContentArea as="div" className="py-8 md:py-10">
        <section className="space-y-5 border-b border-border">
          <div className="space-y-2.5">
            <PageHeading size="sm" title="iOS 26 Liquid Glass 대응 앱" />
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted-foreground [word-break:keep-all]">
              {getTierDescription(tier)}
              <a
                href={TIER_CRITERIA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-10 items-center gap-1 text-sm pointer-fine:min-h-0 ${textLinkClassName}`}
              >
                평가 기준
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </p>
          </div>

          <Form action="/apps" role="search" className="relative max-w-xl">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              name={APPS_SEARCH_PARAM}
              aria-label="앱 이름 또는 설명 검색"
              placeholder="내 앱 찾기"
              enterKeyHint="search"
              className={`${inputClassName} pl-9`}
            />
          </Form>

          <TierTabs currentTier={tier} counts={counts} />
        </section>

        <section className="pt-6 md:pt-8">
          <HomeAppsClient
            key={tier}
            initialApps={initialApps}
            initialNextCursor={initialNextCursor}
            initialTotalCount={initialTotalCount}
            tier={tier}
            initialError={initialError}
          />
        </section>
      </ContentArea>
    </>
  );
}
