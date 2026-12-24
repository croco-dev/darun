import { gql } from '@apollo/client';
import { ProductDetailPage } from '@darun/pages-shell';
import { getLocalizedTag } from '@darun/products-shell';
import { ProductDiscontinuationNoticeOnDetailDocument } from '@darun/provider-graphql';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { cache, Suspense } from 'react';
import { JsonLd } from '../../../../lib/seo/json-ld';
import { buildShareMetadata, getOgLocale, getSiteName } from '../../../../lib/seo/metadata';
import { absolutePublicUrl, buildAlternates, normalizeLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { RecordView } from '../../../ResumeDiscovery';
import { CompanionProductSection } from './CompanionProductSection';
import { DiscontinuationNoticePage } from './DiscontinuationNoticePage';
import { ProductMagazineSection } from './ProductMagazineSection';

const productQuery = gql`
  query ProductBySlugOnProductDetailPageMetadata($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      name
      summary
      logoUrl
      description
      tags {
        name
      }
    }
  }
`;

const productAuthorQuery = gql`
  query ProductAuthorOnProductDetailPage($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      ownedCompany {
        name
      }
    }
  }
`;

type Props = {
  params: Promise<{ locale: string; slug: string }>;
};

type ProductBySlugData = {
  productBySlug?: {
    id: string;
    name: string;
    summary?: string;
    logoUrl?: string;
    description?: string;
    tags: { name: string }[];
  };
};

const getProductBySlug = cache(async (slug: string, locale: string) => {
  const { data } = await getClient().query<ProductBySlugData>({
    query: productQuery,
    variables: { slug, locale },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });

  return data?.productBySlug;
});

const getDiscontinuationNotice = cache(async (slug: string) => {
  const { data } = await getClient({ static: true }).query({
    query: ProductDiscontinuationNoticeOnDetailDocument,
    variables: { slug },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  return data?.productDiscontinuationNotice;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const currentLocale = normalizeLocale(resolvedParams.locale);

  const product = await getProductBySlug(resolvedParams.slug, currentLocale);

  if (!product?.name) {
    const notice = await getDiscontinuationNotice(resolvedParams.slug);
    if (!notice) return notFound();
    const t = await getTranslations({ locale: currentLocale, namespace: 'DiscontinuationNotice' });
    const title = t('title', { name: notice.name });
    const description = t('description', { date: notice.endedOn });
    const alternates = buildAlternates({
      locale: currentLocale,
      pathname: `/products/${encodeURIComponent(resolvedParams.slug)}`,
      includeMarkdownAlternate: true,
    });
    return {
      title,
      description,
      alternates,
      ...buildShareMetadata({ locale: currentLocale, title, description, url: alternates.canonical }),
    };
  }

  const name = product.name;
  const summary = product.summary;
  const logoUrl = product.logoUrl;

  const titleSuffix = currentLocale === 'en' ? 'Darun: Compare Services in One Place' : '다른: 서비스 비교를 한 곳에서';
  const pageTitle = `${name} - ${titleSuffix}`;
  const defaultDesc =
    currentLocale === 'en'
      ? `Discover features, company info, and alternatives for ${name} on Darun.`
      : `${name}의 주요 기능, 회사 정보, 대안 서비스를 다른(darun)에서 확인해보세요.`;
  const description = summary || defaultDesc;

  const alternates = buildAlternates({
    locale: currentLocale,
    pathname: `/products/${encodeURIComponent(resolvedParams.slug)}`,
    includeMarkdownAlternate: true,
  });
  const canonicalUrl = alternates.canonical;
  const ogImageUrl = createOgImageUrl({ name, summary, logoUrl });

  return {
    title: pageTitle,
    description,
    alternates,
    openGraph: {
      title: pageTitle,
      description,
      url: canonicalUrl,
      siteName: getSiteName(currentLocale),
      type: 'website',
      locale: getOgLocale(currentLocale),
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: description,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle,
      description,
      images: [ogImageUrl],
    },
  };
}

const createOgImageUrl = ({ name, summary, logoUrl }: { name: string; summary?: string; logoUrl?: string }) => {
  const url = new URL('https://darun-image.doda.dev/');
  url.searchParams.set('format', 'png');
  url.searchParams.set('type', 'service');
  url.searchParams.set('name', name);
  if (summary) url.searchParams.set('desc', summary);
  if (logoUrl) url.searchParams.set('logo', logoUrl);
  return url.toString();
};

async function ProductStructuredData({
  product,
  slug,
  locale,
  canonicalUrl,
}: {
  product: NonNullable<ProductBySlugData['productBySlug']>;
  slug: string;
  locale: ReturnType<typeof normalizeLocale>;
  canonicalUrl: string;
}) {
  const { data, error } = await getClient().query<{ productBySlug?: { ownedCompany?: { name: string } } }>({
    query: productAuthorQuery,
    variables: { slug, locale },
    errorPolicy: 'all',
  });
  const company = error ? undefined : data?.productBySlug?.ownedCompany;
  const author = company ? { '@type': 'Organization', name: company.name } : undefined;
  const titleSuffix = locale === 'en' ? 'Darun: Compare Services in One Place' : '다른: 서비스 비교를 한 곳에서';
  const pageTitle = `${product.name} - ${titleSuffix}`;

  const softwareAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: product.name,
    description: product.summary || product.description || '',
    url: canonicalUrl,
    applicationCategory: getLocalizedTag(product.tags?.[0]?.name ?? 'Software', locale),
    ...(product.logoUrl && { image: product.logoUrl }),
    ...(author && { author }),
  };

  const webPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemPage',
    name: pageTitle,
    description: product.summary || product.description || '',
    url: canonicalUrl,
    mainEntity: softwareAppJsonLd,
    ...(product.logoUrl && { image: product.logoUrl }),
    ...(author && { author }),
  };

  return <JsonLd id="product-structured-data" data={webPageJsonLd} />;
}

async function ProductDetailPageWithJsonLd({ params }: Props) {
  const resolvedParams = await params;
  const { slug } = resolvedParams;
  const currentLocale = normalizeLocale(resolvedParams.locale);
  const product = await getProductBySlug(slug, currentLocale);

  if (!product?.name) {
    const notice = await getDiscontinuationNotice(slug);
    if (!notice) return notFound();
    return <DiscontinuationNoticePage notice={notice} locale={currentLocale} />;
  }

  const canonicalUrl = absolutePublicUrl(currentLocale, `/products/${encodeURIComponent(slug)}`);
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
        name: product.name,
        item: canonicalUrl,
      },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumbList} />
      <RecordView id={product.id} />
      <ProductDetailPage
        params={resolvedParams}
        productName={product.name}
        companionProducts={<CompanionProductSection key={`companions:${slug}`} slug={slug} locale={currentLocale} />}
        relatedMagazines={<ProductMagazineSection key={product.id} productId={product.id} locale={currentLocale} />}
      />
      <Suspense fallback={null}>
        <ProductStructuredData product={product} slug={slug} locale={currentLocale} canonicalUrl={canonicalUrl} />
      </Suspense>
    </>
  );
}

export default ProductDetailPageWithJsonLd;
