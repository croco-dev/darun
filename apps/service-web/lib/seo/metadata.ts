import type { Metadata } from 'next';
import { buildAlternates, type PublicLocale, PUBLIC_ORIGIN } from './url';

const SITE_NAME = '다른(darun)';

const LOCALE_TO_OG_LOCALE: Record<PublicLocale, string> = {
  ko: 'ko_KR',
  en: 'en_US',
};

export const SITE_COPY: Record<
  PublicLocale,
  {
    title: string;
    description: string;
    ogImageAlt: string;
    rankingTitle: string;
    rankingDescription: string;
    categoriesDescription: string;
    recentDescription: string;
    releasesDescription: string;
    actionsDescription: string;
    featureDiscoveryDescription: string;
    magazinesDescription: string;
    searchTitle: string;
    searchDescription: string;
    aboutTitle: string;
    aboutDescription: string;
  }
> = {
  ko: {
    title: '다른 - 서비스 비교를 한 곳에서',
    description:
      '서비스의 특징과 대안을 한곳에서 찾고 비교합니다. 다양한 소프트웨어, 웹사이트, 애플리케이션을 검색하고 정보를 확인해보세요.',
    ogImageAlt: '서비스의 특징과 대안을 한곳에서 찾고 비교합니다',
    rankingTitle: '인기 서비스 랭킹 Top 30 - 다른',
    rankingDescription: '추천 수와 등록 시점을 반영한 서비스 순위입니다. 서비스의 특징과 대안을 확인해보세요.',
    categoriesDescription: '카테고리별로 다양한 서비스와 대안을 찾아보세요.',
    recentDescription: '다른(darun)에 새로 등록된 서비스를 등록된 순서대로 확인해보세요.',
    releasesDescription: '서비스에 새로 나온 기능을 최근 순서로 확인해보세요.',
    actionsDescription: '서비스의 공식 문서와 다운로드 페이지로 바로 이동할 수 있는 링크를 모았습니다.',
    featureDiscoveryDescription: '필요한 기능을 고르면 그 기능이 있는 서비스를 찾아 비교할 수 있습니다.',
    magazinesDescription: '서비스를 고르고 활용하는 데 도움이 되는 글을 모았습니다.',
    searchTitle: '서비스 둘러보기 - 다른',
    searchDescription: '찾으시는 서비스의 특징과 대안을 검색해보세요.',
    aboutTitle: '다른 소개 및 안내 - 다른',
    aboutDescription: '서비스 발견 및 비교 플랫폼 다른(darun)의 서비스 소개와 안내입니다.',
  },
  en: {
    title: 'Darun - Compare Services in One Place',
    description:
      'Discover and compare software, websites, and applications in one place. Explore features, alternatives, and company info.',
    ogImageAlt: 'Discover and compare software, websites, and applications in one place',
    rankingTitle: 'Top 30 Popular Services - Darun',
    rankingDescription: 'Services ranked using votes and publication recency. Explore their features and alternatives.',
    categoriesDescription: 'Browse services and alternatives by category.',
    recentDescription: 'See the services most recently added to Darun, newest first.',
    releasesDescription: 'See which features services have released recently, newest first.',
    actionsDescription: 'Go straight to the official documentation and download pages of each service.',
    featureDiscoveryDescription: 'Choose a feature you need to find and compare the services that have it.',
    magazinesDescription: 'Articles that help you choose services and get more out of them.',
    searchTitle: 'Browse services - Darun',
    searchDescription: 'Search for software, tools, and alternatives on Darun.',
    aboutTitle: 'About Darun - Service Overview',
    aboutDescription: 'Learn about Darun, a discovery and comparison platform for web services and applications.',
  },
};

export function getSiteName(locale?: PublicLocale): string {
  return locale === 'en' ? 'Darun' : SITE_NAME;
}

export function getOgLocale(locale: PublicLocale): string {
  return LOCALE_TO_OG_LOCALE[locale] ?? 'ko_KR';
}

export function defaultShareImages(locale: PublicLocale) {
  return [
    { url: `${PUBLIC_ORIGIN}/images/share-${locale}.png`, width: 1200, height: 630, alt: SITE_COPY[locale].ogImageAlt },
  ];
}

/** Next replaces the layout's openGraph and twitter objects as a whole, so a page that sets a title needs all of them. */
export function buildShareMetadata({
  locale,
  title,
  description = SITE_COPY[locale].description,
  url,
}: {
  locale: PublicLocale;
  title: string;
  description?: string;
  url?: string;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  const images = defaultShareImages(locale);
  return {
    openGraph: {
      title,
      description,
      url,
      siteName: getSiteName(locale),
      type: 'website',
      locale: getOgLocale(locale),
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images: images.map(image => image.url) },
  };
}

export function productMetaDescription(
  { name, summary }: { name: string; summary?: string | null },
  locale: PublicLocale
): string {
  if (summary) return summary;
  return locale === 'en'
    ? `Discover features, company info, and alternatives for ${name} on Darun.`
    : `${name}의 주요 기능, 회사 정보, 대안 서비스를 다른(darun)에서 확인해보세요.`;
}

/** A list page's own name says little in a search result, so its title carries the site name. */
export function listPageTitle(name: string, locale: PublicLocale): string {
  return `${name} - ${locale === 'en' ? 'Darun' : '다른'}`;
}

export function buildListPageMetadata({
  locale,
  name,
  description,
  pathname,
}: {
  locale: PublicLocale;
  name: string;
  description: string;
  pathname: string;
}): Metadata {
  const title = listPageTitle(name, locale);
  const alternates = buildAlternates({ locale, pathname });
  return {
    title,
    description,
    alternates,
    ...buildShareMetadata({ locale, title, description, url: alternates.canonical }),
  };
}

export function buildRootLayoutMetadata(locale: PublicLocale = 'ko'): Metadata {
  const copy = SITE_COPY[locale];
  return {
    metadataBase: new URL(PUBLIC_ORIGIN),
    title: {
      default: copy.title,
      template: '%s',
    },
    description: copy.description,
    ...buildShareMetadata({ locale, title: copy.title }),
    // We intentionally do not set root canonical here so child pages own their canonical identity
  };
}

export function buildHomePageMetadata(locale: PublicLocale): Metadata {
  const copy = SITE_COPY[locale];
  const alternates = buildAlternates({ locale, pathname: '/', includeMarkdownAlternate: true });

  return {
    title: copy.title,
    description: copy.description,
    alternates,
    ...buildShareMetadata({ locale, title: copy.title, url: alternates.canonical }),
  };
}
