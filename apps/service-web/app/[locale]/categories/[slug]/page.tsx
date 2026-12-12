import { Layout } from '@darun/ui-layout';
import { Metadata } from 'next';
import { JsonLd } from '../../../../lib/seo/json-ld';
import { getOgLocale, getSiteName } from '../../../../lib/seo/metadata';
import { absolutePublicUrl, buildAlternates, normalizeLocale } from '../../../../lib/seo/url';
import { requireCategory } from '../../../getCategory';
import { CategoryDiscovery } from './CategoryDiscovery';
import { SavedCategoryResults } from './SavedCategoryResults';

type Props = {
  params: Promise<{ slug: string; locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const category = await requireCategory(slug);

  const label = currentLocale === 'ko' ? category.labelKo : category.labelEn;
  const title = currentLocale === 'ko' ? `${label} 카테고리 - 다른` : `${label} Category - Darun`;
  const description =
    currentLocale === 'ko'
      ? `${label} 서비스들의 특징과 대안을 확인해보세요.`
      : `Explore ${label} software, tools, and alternatives on Darun.`;

  const alternates = buildAlternates({
    locale: currentLocale,
    pathname: `/categories/${encodeURIComponent(slug)}`,
    includeMarkdownAlternate: true,
  });
  const canonicalUrl = alternates.canonical;

  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: getSiteName(currentLocale),
      locale: getOgLocale(currentLocale),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function CategoryPage({ params }: Props) {
  const { slug, locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const category = await requireCategory(slug);
  const label = currentLocale === 'ko' ? category.labelKo : category.labelEn;
  const canonicalUrl = absolutePublicUrl(currentLocale, `/categories/${encodeURIComponent(slug)}`);
  const pageTitle = currentLocale === 'ko' ? `${label} 카테고리 - 다른` : `${label} Category - Darun`;
  const description =
    currentLocale === 'ko'
      ? `${label} 서비스들의 특징과 대안을 확인해보세요.`
      : `Explore ${label} software, tools, and alternatives on Darun.`;

  const breadcrumbList = {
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
        name: label,
        item: canonicalUrl,
      },
    ],
  };

  const collectionPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: pageTitle,
    description,
    url: canonicalUrl,
  };

  return (
    <Layout>
      <JsonLd data={breadcrumbList} />
      <JsonLd data={collectionPageJsonLd} />
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <SavedCategoryResults
          key={slug}
          locale={currentLocale}
          slug={slug}
          labelKo={category.labelKo}
          labelEn={category.labelEn}
        >
          <CategoryDiscovery slug={slug} />
        </SavedCategoryResults>
      </main>
    </Layout>
  );
}
