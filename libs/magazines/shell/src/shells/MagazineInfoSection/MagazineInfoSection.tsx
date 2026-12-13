'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { formatCalendarDate, LogoImage } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { productMentionHref } from '../../mentions';
import { MagazineArticle } from './MagazineArticle';

const MAGAZINE_QUERY = gql`
  query MagazineBySlugOnInfoSection($slug: String!) {
    magazineBySlug(slug: $slug) {
      id
      title
      summary
      content
      backgroundImageUrl
      publishedAt
      changeReason
      changedAt
      author {
        name
      }
      featuredProducts {
        id
        name
        slug
        summary
        logoUrl
      }
    }
  }
`;

type MagazineInfoSectionProps = { slug: string };

export const MagazineInfoSection = ({ slug }: MagazineInfoSectionProps) => {
  const t = useTranslations('Magazine');
  const locale = useLocale();
  const { data } = useSuspenseQuery<{
    magazineBySlug?: {
      id: string;
      title?: string | null;
      summary?: string | null;
      content?: string | null;
      backgroundImageUrl?: string | null;
      changedAt?: string | null;
      changeReason?: string | null;
      publishedAt?: string | null;
      author?: { name?: string | null } | null;
      featuredProducts: { id: string; name: string; slug: string; summary: string; logoUrl: string }[];
    } | null;
  }>(MAGAZINE_QUERY, {
    variables: { slug },
    fetchPolicy: 'no-cache',
  });

  const magazine = data?.magazineBySlug;
  if (!magazine) return notFound();

  const title = magazine.title ?? t('info.title');
  const featuredProducts = (magazine.featuredProducts ?? []).map(product => ({
    ...product,
    marker: productMentionHref(magazine.id, product.id),
    href: `/${locale}/products/${encodeURIComponent(product.slug)}`,
  }));
  return (
    <>
      {magazine.changeReason && magazine.changedAt && (
        <aside className="rounded-card border border-dark-150 bg-surface-50 p-4 text-sm text-dark-900">
          <strong>
            {t('index.changedLabel')} ·{' '}
            <time dateTime={magazine.changedAt}>{formatCalendarDate(magazine.changedAt, '', locale)}</time>
          </strong>
          <p className="mt-1 break-words">{magazine.changeReason}</p>
        </aside>
      )}
      <MagazineArticle
        title={title}
        summary={magazine.summary ?? t('info.summary')}
        body={magazine.content}
        mentions={{ products: featuredProducts, details: t('info.details'), close: t('info.close') }}
        badge={t('info.badge')}
        contentLabel={t('content.label', { title })}
        emptyLabel={t('content.empty')}
        sectionNavigation={{ label: t('content.contents'), back: t('content.backToContents') }}
        backgroundImageUrl={magazine.backgroundImageUrl}
        publication={{
          authorName: magazine.author?.name,
          formattedDate: formatCalendarDate(magazine.publishedAt, '', locale),
          publishedAt: magazine.publishedAt,
        }}
      />
      {featuredProducts.length > 0 && (
        <section aria-label={t('info.featuredProducts')} className="min-w-0">
          <h2 className="mb-3 text-lg font-semibold text-dark-900">{t('info.featuredProducts')}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {featuredProducts.map(product => (
              <li key={product.id} className="min-w-0">
                <Link
                  href={product.href}
                  className="flex h-full items-start gap-3 rounded-card-lg border border-dark-150 bg-white p-4 hover:border-dark-400 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <LogoImage
                    src={product.logoUrl}
                    fallbackSrc="/images/default-product-icon.svg"
                    alt=""
                    width={40}
                    height={40}
                    className="size-10 shrink-0 rounded object-contain"
                  />
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="font-semibold text-dark-900">{product.name}</p>
                    {product.summary && <p className="mt-1 text-sm text-dark-600">{product.summary}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};
