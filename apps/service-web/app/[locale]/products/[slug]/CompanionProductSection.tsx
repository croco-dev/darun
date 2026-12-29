'use client';

import { gql, NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { CompanionProductsOnProductDetailDocument } from '@darun/provider-graphql';
import { Button, cn, EmptyState, focusRingClassName, SectionHeader } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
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
    <section aria-label={t('title')} className="flex flex-col gap-4 md:gap-5">
      <SectionHeader title={t('title')} />
      {items.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map(item => (
            <li
              key={item.productId}
              className="min-w-0 rounded-card-lg border border-border bg-background p-4 break-words shadow-card"
            >
              <Link
                href={`${publicPath(locale, `/products/${encodeURIComponent(item.slug)}`)}?from=companion`}
                prefetch={false}
                className={cn(focusRingClassName, 'rounded-md font-semibold text-foreground hover:underline')}
              >
                {item.name}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">{item.context}</p>
              {item.integrationDetails && (
                <p className="mt-3 text-sm text-muted-foreground">
                  <strong className="font-semibold text-foreground">{t('integration')}</strong>:{' '}
                  {item.integrationDetails}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {(error || retrying) && (
        <EmptyState
          tone="error"
          title={t('failed')}
          action={
            <Button
              type="button"
              variant="shadow"
              color="secondary"
              size="sm"
              disabled={retrying}
              aria-busy={retrying}
              onClick={() => {
                // A failed retry comes back through the query's error state, which keeps this panel.
                void refetch().catch(() => {});
              }}
            >
              {t(retrying ? 'retrying' : 'retry')}
            </Button>
          }
        />
      )}
    </section>
  );
}
