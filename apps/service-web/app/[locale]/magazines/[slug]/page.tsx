import { gql } from '@apollo/client';
import { MagazineContentPage } from '@darun/pages-shell';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { NO_INDEX_ROBOTS } from '../../../../lib/seo/indexability';
import { JsonLd } from '../../../../lib/seo/json-ld';
import { defaultShareImages, getSiteName } from '../../../../lib/seo/metadata';
import { absolutePublicUrl, magazineCanonicalUrl, normalizeLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { MagazineBackground } from './MagazineBackground';
import { MagazineReadingNavigation } from './MagazineReadingNavigation';

const magazineQuery = gql`
  query MagazineBySlugOnMagazinePageMetadata($slug: String!) {
    magazineBySlug(slug: $slug) {
      title
      summary
      backgroundImageUrl
      publishedAt
      updatedAt
      author {
        name
      }
    }
  }
`;

type MagazineQueryData = {
  magazineBySlug?: {
    title: string;
    summary?: string;
    backgroundImageUrl?: string;
    publishedAt?: string;
    updatedAt?: string;
    author?: {
      name: string;
    };
  };
};

type Props = {
  searchParams?: Promise<{ fromArticle?: string | string[] }>;
  params: Promise<{ locale: string; slug: string }>;
};

const getMagazine = cache(async (slug: string, _locale: string) => {
  const { data } = await getClient().query<MagazineQueryData>({
    query: magazineQuery,
    variables: { slug },
  });
  return data;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const currentLocale = normalizeLocale(resolvedParams.locale);
  const isEn = currentLocale === 'en';

  const data = await getMagazine(resolvedParams.slug, currentLocale);

  if (!data?.magazineBySlug?.title) {
    return notFound();
  }

  const { title, summary, backgroundImageUrl, author } = data.magazineBySlug;
  const description =
    summary ||
    (isEn ? 'Comparison and analysis magazine of various services.' : '다양한 서비스의 비교와 분석 매거진입니다.');
  const canonicalUrl = magazineCanonicalUrl(resolvedParams.slug);

  return {
    title: isEn ? `${title} - Darun: Service comparison in one place` : `${title} - 다른: 서비스 비교를 한 곳에서`,
    description,
    alternates: {
      canonical: canonicalUrl,
      // Note: magazine is ko-only content; en hreflang alternate is intentionally omitted
    },
    robots: isEn ? NO_INDEX_ROBOTS : undefined,
    openGraph: {
      title: isEn ? `${title} - Darun` : `${title} - 다른`,
      description,
      siteName: getSiteName(currentLocale),
      url: canonicalUrl,
      type: 'article',
      locale: isEn ? 'en_US' : 'ko_KR',
      images: backgroundImageUrl
        ? [
            {
              url: backgroundImageUrl,
              width: 1200,
              height: 630,
              alt: title,
            },
          ]
        : defaultShareImages(currentLocale),
    },
    twitter: {
      card: 'summary_large_image',
      title: isEn ? `${title} - Darun` : `${title} - 다른`,
      description,
      images: backgroundImageUrl ? [backgroundImageUrl] : defaultShareImages(currentLocale).map(image => image.url),
    },
    authors: author ? [{ name: author.name }] : undefined,
  };
}

async function MagazineContentPageWithJsonLd({ params, searchParams }: Props) {
  const { locale, slug: encodedSlug } = await params;
  const currentLocale = normalizeLocale(locale);
  // Next encodes page component params, while generateMetadata receives the matched slug.
  const slug = decodeURIComponent(encodedSlug);

  const data = await getMagazine(slug, currentLocale);
  const magazine = data?.magazineBySlug;
  if (!magazine) return notFound();

  const canonicalUrl = magazineCanonicalUrl(slug);

  const articleJsonLd = magazine
    ? {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: magazine.title,
        description: magazine.summary || '',
        mainEntityOfPage: canonicalUrl,
        ...(magazine.backgroundImageUrl && { image: magazine.backgroundImageUrl }),
        datePublished: magazine.publishedAt,
        dateModified: magazine.updatedAt || magazine.publishedAt,
        ...(magazine.author && {
          author: {
            '@type': 'Person',
            name: magazine.author.name,
          },
        }),
      }
    : null;

  const breadcrumbList = magazine
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: currentLocale === 'en' ? 'Home' : '홈',
            item: absolutePublicUrl(currentLocale, '/'),
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: magazine.title,
            item: canonicalUrl,
          },
        ],
      }
    : null;

  return (
    <>
      {articleJsonLd && <JsonLd data={articleJsonLd} />}
      {breadcrumbList && <JsonLd data={breadcrumbList} />}
      <MagazineContentPage
        beforeArticle={
          <Suspense fallback={null}>
            <MagazineBackground locale={currentLocale} slug={slug} searchParams={searchParams} />
          </Suspense>
        }
        params={{ locale, slug }}
        title={magazine.title}
      >
        <Suspense fallback={null}>
          <MagazineReadingNavigation locale={currentLocale} slug={slug} />
        </Suspense>
      </MagazineContentPage>
    </>
  );
}

export default MagazineContentPageWithJsonLd;
