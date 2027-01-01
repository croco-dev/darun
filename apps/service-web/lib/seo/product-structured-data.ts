import { getLocalizedTag } from '@darun/products-shell/labels';
import { productMetaDescription } from './metadata';
import type { PublicLocale } from './url';

type StructuredProduct = {
  name: string;
  summary?: string;
  logoUrl?: string;
  tags?: readonly { name: string }[];
};

type ProductDetails = {
  ownedCompany?: { name: string } | null;
  links?: readonly { link: string; role?: string | null }[] | null;
};

export function buildProductStructuredData({
  product,
  details,
  locale,
  canonicalUrl,
}: {
  product: StructuredProduct;
  details: ProductDetails | null | undefined;
  locale: PublicLocale;
  canonicalUrl: string;
}) {
  const company = details?.ownedCompany;
  const officialUrl = details?.links?.find(link => link.role === 'official')?.link;
  const titleSuffix = locale === 'en' ? 'Darun: Compare Services in One Place' : '다른: 서비스 비교를 한 곳에서';
  const shared = {
    '@context': 'https://schema.org',
    description: productMetaDescription(product, locale),
    url: canonicalUrl,
    ...(product.logoUrl && { image: product.logoUrl }),
  };

  return {
    ...shared,
    '@type': 'ItemPage',
    name: `${product.name} - ${titleSuffix}`,
    mainEntity: {
      ...shared,
      '@type': 'SoftwareApplication',
      name: product.name,
      applicationCategory: getLocalizedTag(product.tags?.[0]?.name ?? 'Software', locale),
      ...(officialUrl && { sameAs: officialUrl }),
      ...(company && { author: { '@type': 'Organization', name: company.name } }),
    },
  };
}
