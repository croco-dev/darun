import { supabase } from '@/lib/supabase';
import { ContentArea } from '@darun/ui';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { fetchAppsPage, normalizeAppsSearchTerm } from './app-list';
import AppsClient from './AppsClient';
import { APPS_SEARCH_PARAM } from './search-param';

const getCatalogFirstPage = unstable_cache(() => fetchAppsPage(supabase), ['tier-apps-first-page'], {
  revalidate: 3600,
});

export const metadata: Metadata = {
  referrer: 'strict-origin',
  title: '전체 앱 목록',
  description: '다른티어에 등록된 앱을 이름과 설명으로 검색하고 Liquid Glass 대응 분류를 확인하세요.',
  openGraph: {
    title: '전체 앱 목록 - 다른티어',
    description: '다른티어에 등록된 앱을 검색하고 티어별 분류를 확인하세요.',
  },
};

export default async function AllAppsPage({ searchParams }: PageProps<'/apps'>) {
  const query = (await searchParams)[APPS_SEARCH_PARAM];
  const searchTerm = normalizeAppsSearchTerm((Array.isArray(query) ? query[0] : query) ?? '');
  const pageRequest = searchTerm ? fetchAppsPage(supabase, { searchTerm }) : getCatalogFirstPage();
  const firstPage = await pageRequest.catch((error: unknown) => {
    if (searchTerm) console.error('Error fetching searched apps');
    else console.error('Error fetching apps:', error);
    throw new Error('앱 목록을 불러오지 못했습니다. 다시 시도해 주세요.');
  });

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <AppsClient
        initialSearchTerm={searchTerm}
        initialApps={firstPage.apps}
        initialTotalCount={firstPage.totalCount ?? 0}
        initialNextCursor={firstPage.nextCursor}
      />
    </ContentArea>
  );
}
