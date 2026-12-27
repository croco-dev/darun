import { SearchProductPage } from '@darun/pages-shell';
import { sanitizeQuery, TITLE_MAX_LENGTH } from '@darun/sanitize';
import { normalizeSearchQuery } from '@darun/ui-layout';
import { Metadata } from 'next';

import { NO_INDEX_ROBOTS } from '../../../../lib/seo/indexability';
import { buildShareMetadata, SITE_COPY } from '../../../../lib/seo/metadata';
import { normalizeLocale } from '../../../../lib/seo/url';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const copy = SITE_COPY[currentLocale];
  const resolvedSearchParams = (await searchParams) ?? {};
  const query = normalizeSearchQuery(resolvedSearchParams.query);

  const sanitizedQuery = query && !/^https?:\/\//i.test(query) ? sanitizeQuery(query) : undefined;

  const titleSuffix = currentLocale === 'en' ? ' Search Results - Darun' : ' 검색 결과 - 다른';
  const title = sanitizedQuery
    ? `${sanitizeQuery(sanitizedQuery, TITLE_MAX_LENGTH - titleSuffix.length)}${titleSuffix}`
    : copy.searchTitle;

  const description = sanitizedQuery
    ? currentLocale === 'en'
      ? `Search results for ${sanitizedQuery} on Darun.`
      : `‘${sanitizedQuery}’ 서비스 검색 결과입니다.`
    : copy.searchDescription;

  return {
    title,
    description,
    robots: NO_INDEX_ROBOTS,
    ...buildShareMetadata({ locale: currentLocale, title, description }),
  };
}

export default async function Page({ searchParams }: Props) {
  const resolvedSearchParams = (await searchParams) ?? {};

  return <SearchProductPage searchParams={resolvedSearchParams} />;
}
