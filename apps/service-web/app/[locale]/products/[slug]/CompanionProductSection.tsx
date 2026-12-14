'use client';

import { gql, NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { CompanionProductsOnProductDetailDocument } from '@darun/provider-graphql';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { publicPath, type PublicLocale } from '../../../../lib/seo/url';

gql`
  query CompanionProductsOnProductDetail($slug: String!) {
    companionProducts(slug: $slug) {
      productId
      name
      slug
      context
      integrationDetails
    }
  }
`;

export function CompanionProductSection({ slug, locale }: Readonly<{ slug: string; locale: PublicLocale }>) {
  const t = useTranslations('CompanionProducts');
  const { data, error, refetch, networkStatus } = useQuery(CompanionProductsOnProductDetailDocument, {
    variables: { slug },
    fetchPolicy: 'network-only',
  });
  const items = data?.companionProducts ?? [];
  const retrying = networkStatus === NetworkStatus.refetch;

  if (!items.length && !error && !retrying) return null;

  return (
    <section aria-labelledby="companion-products" className="flex flex-col gap-4">
      <h2 id="companion-products" className="text-xl font-bold tracking-tight text-dark-900">
        {t('title')}
      </h2>
      {items.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map(item => (
            <li key={item.productId} className="min-w-0 rounded-xl border border-dark-150 bg-white p-4 break-words">
              <Link
                href={publicPath(locale, `/products/${encodeURIComponent(item.slug)}`)}
                prefetch={false}
                className="font-semibold text-dark-900 hover:underline focus-visible:outline-2"
              >
                {item.name}
              </Link>
              <p className="mt-1 text-sm text-dark-700">{item.context}</p>
              {item.integrationDetails && (
                <p className="mt-3 text-sm text-dark-700">
                  <strong>{t('integration')}</strong>: {item.integrationDetails}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {(error || retrying) && (
        <>
          {error && (
            <p role="alert" className="text-sm text-dark-700">
              {t('failed')}
            </p>
          )}
          <button
            type="button"
            aria-disabled={retrying}
            aria-busy={retrying}
            onClick={() => {
              if (!retrying) void refetch().catch(() => {});
            }}
            className="self-start rounded-lg border border-dark-200 px-4 py-2 text-sm font-semibold focus-visible:outline-2"
          >
            {t(retrying ? 'retrying' : 'retry')}
          </button>
        </>
      )}
    </section>
  );
}
