'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { OtherCompanyProductsDocument } from '@darun/provider-graphql';
import { useLocale, useTranslations } from 'next-intl';
import { ProductCard } from '../ProductCard';
import { ProductSectionContent, productSectionQueryOptions } from '../ProductSectionContent';

gql`
  query OtherCompanyProducts($slug: String!, $companyId: ID!, $locale: String!) {
    otherCompanyProducts(slug: $slug, companyId: $companyId, locale: $locale) {
      id
      slug
      name
      logoUrl
      summary
      tags {
        id
        name
      }
    }
  }
`;

export function OtherCompanyProducts({ slug, companyId }: { slug: string; companyId: string }) {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.company');
  const { data, error, refetch } = useSuspenseQuery(OtherCompanyProductsDocument, {
    ...productSectionQueryOptions,
    variables: { slug, companyId, locale },
  });
  const products = data?.otherCompanyProducts ?? [];

  return (
    <ProductSectionContent error={error} refetch={refetch}>
      {products.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-base font-bold tracking-tight text-foreground">{t('otherProducts')}</h3>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {products.map(product => (
              <li key={product.id} className="min-w-0">
                <ProductCard
                  product={product}
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=company`}
                  source="company"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </ProductSectionContent>
  );
}
