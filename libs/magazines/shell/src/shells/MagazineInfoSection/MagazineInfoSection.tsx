'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { cn, ExternalLink, focusRingClassName, LogoImage, SectionHeader } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { magazineArticlePath } from '@darun/utils-router/paths';
import { useLocale, useTranslations } from 'next-intl';
import { formatMagazineDate } from '../../magazineDate';
import { productMentionHref } from '../../mentions';
import { MagazineArticle } from './MagazineArticle';
import { ReaderQuestions } from './ReaderQuestions';

const MAGAZINE_QUERY = gql`
  query MagazineBySlugOnInfoSection($slug: String!) {
    magazineBySlug(slug: $slug) {
      id
      title
      summary
      content
      usageRecord {
        work
        plan
        environment
        scope
      }
      backgroundImageUrl
      publishedAt
      changeReason
      changedAt
      author {
        name
      }
      citations {
        title
        url
        relatedArticles {
          slug
          title
        }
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
      usageRecord?: { work: string; plan: string; environment: string; scope: string } | null;
      backgroundImageUrl?: string | null;
      changedAt?: string | null;
      changeReason?: string | null;
      publishedAt?: string | null;
      author?: { name?: string | null } | null;
      citations?: { title: string; url: string; relatedArticles: { title: string; slug: string }[] }[] | null;
      featuredProducts: { id: string; name: string; slug: string; summary: string; logoUrl: string }[];
    } | null;
  }>(MAGAZINE_QUERY, {
    variables: { slug },
    fetchPolicy: 'no-cache',
  });

  const magazine = data?.magazineBySlug;
  if (!magazine) return notFound();

  const title = magazine.title ?? t('info.title');
  const { usageRecord } = magazine;
  const featuredProducts = (magazine.featuredProducts ?? []).map(product => ({
    ...product,
    marker: productMentionHref(magazine.id, product.id),
    href: `/${locale}/products/${encodeURIComponent(product.slug)}?from=magazine`,
  }));
  return (
    <>
      {magazine.changeReason && magazine.changedAt && (
        <aside className="rounded-card border border-border bg-muted p-4 text-sm text-foreground">
          <strong>
            {t('index.changedLabel')} ·{' '}
            <time dateTime={magazine.changedAt}>{formatMagazineDate(magazine.changedAt, locale)}</time>
          </strong>
          <p className="mt-1 break-words">{magazine.changeReason}</p>
        </aside>
      )}
      <MagazineArticle
        title={title}
        summary={magazine.summary ?? t('info.summary')}
        body={magazine.content}
        usage={
          usageRecord && {
            heading: t('usage.heading'),
            entries: (['work', 'plan', 'environment', 'scope'] as const).map(key => ({
              label: t(`usage.${key}`),
              value: usageRecord[key],
            })),
          }
        }
        mentions={{ products: featuredProducts, details: t('info.details'), close: t('info.close') }}
        badge={t('info.badge')}
        contentLabel={t('content.label', { title })}
        emptyLabel={t('content.empty')}
        sectionNavigation={{ label: t('content.contents'), back: t('content.backToContents') }}
        backgroundImageUrl={magazine.backgroundImageUrl}
        publication={{
          authorName: magazine.author?.name,
          formattedDate: formatMagazineDate(magazine.publishedAt, locale),
          publishedAt: magazine.publishedAt,
        }}
      />
      {magazine.citations && magazine.citations.length > 0 && (
        <section aria-label={t('info.sources')} className="flex min-w-0 flex-col gap-3">
          <SectionHeader size="sm" title={t('info.sources')} />
          <ul className="divide-y divide-border rounded-card-lg border border-border bg-background px-4 wrap-anywhere">
            {magazine.citations.map(source => (
              <li key={source.url} className="py-4">
                <a
                  href={source.url}
                  rel="noreferrer"
                  target="_blank"
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md font-semibold text-foreground hover:underline hover:underline-offset-4',
                    focusRingClassName
                  )}
                >
                  {source.title}
                  <ExternalLink size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                </a>
                <p className="mt-1 text-sm text-muted-foreground">{new URL(source.url).hostname}</p>
                {source.relatedArticles.length > 0 && (
                  <>
                    <h3 className="mt-3 text-sm font-medium text-muted-foreground">{t('info.relatedBySource')}</h3>
                    <ul>
                      {source.relatedArticles.map(article => (
                        <li key={article.slug}>
                          <Link
                            className={cn(
                              'inline-flex min-h-10 items-center rounded-md text-foreground underline underline-offset-4 pointer-fine:min-h-0 pointer-fine:py-1',
                              focusRingClassName
                            )}
                            href={`/${locale}${magazineArticlePath(article.slug)}`}
                          >
                            {article.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {featuredProducts.length > 0 && (
        <section aria-label={t('info.featuredProducts')} className="flex min-w-0 flex-col gap-3">
          <SectionHeader size="sm" title={t('info.featuredProducts')} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {featuredProducts.map(product => (
              <li key={product.id} className="min-w-0">
                <Link
                  href={product.href}
                  className={cn(
                    'flex h-full items-start gap-3 rounded-card-lg border border-border bg-background p-4 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-border-strong hover:shadow-card-hover motion-reduce:transition-none',
                    focusRingClassName
                  )}
                >
                  <LogoImage
                    src={product.logoUrl}
                    fallbackSrc="/images/default-product-icon.svg"
                    alt=""
                    width={40}
                    height={40}
                    className="size-10 shrink-0 rounded-lg object-contain"
                  />
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-semibold text-foreground">{product.name}</p>
                    {product.summary && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{product.summary}</p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ReaderQuestions key={magazine.id} magazineId={magazine.id} />
    </>
  );
};
