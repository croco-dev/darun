import { EmptyState, focusRingClassName } from '@darun/ui';
import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../../libs/__generated__/gql';
import { Link } from '../../../../i18n/navigation';
import { magazineArticlePath } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { RefreshPageButton } from '../../RefreshPageButton';

const readingQuery = graphql(`
  query MagazineReadingOnArticle($slug: String!) {
    magazineReading(slug: $slug) {
      authorId
      hasMoreArticles
      otherArticles {
        slug
        title
      }
      series {
        name
        position
        total
        first {
          slug
          title
        }
        previous {
          slug
          title
        }
        next {
          slug
          title
        }
      }
    }
  }
`);

type ArticleLink = { slug: string; title: string };

const linkClassName = `${focusRingClassName} rounded-sm text-foreground underline underline-offset-4 wrap-anywhere`;

export async function MagazineReadingNavigation({ locale, slug }: { locale: 'ko' | 'en'; slug: string }) {
  const result = await getClient({ static: true })
    .query({ query: readingQuery, variables: { slug }, fetchPolicy: 'no-cache' })
    .catch(() => null);
  if (result?.data && !result.data.magazineReading) return null;

  const t = await getTranslations({ locale, namespace: 'Magazine.reading' });
  if (!result?.data?.magazineReading) {
    return (
      <EmptyState
        tone="error"
        title={t('navigationFailed')}
        action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
      />
    );
  }
  const { series, otherArticles, hasMoreArticles, authorId } = result.data.magazineReading;
  const articleHref = (item: ArticleLink) => magazineArticlePath(item.slug);
  const firstIsLinkedElsewhere = series?.first.slug === slug || series?.first.slug === series?.previous?.slug;
  const seriesLinks = series
    ? [
        { label: t('first'), article: firstIsLinkedElsewhere ? null : series.first },
        { label: t('previous'), article: series.previous },
        { label: t('next'), article: series.next },
      ]
    : [];

  return (
    <>
      {series && (
        <nav aria-label={t('series')} className="min-w-0 border-t border-border pt-5">
          <h2 className="text-lg font-semibold text-foreground wrap-anywhere">{series.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('position', { position: series.position, total: series.total })}
          </p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-3">
            {seriesLinks.map(({ label, article }) =>
              article ? (
                <li key={label} className="min-w-0 rounded-card border border-border px-3 py-2">
                  <Link
                    href={articleHref(article)}
                    className={`${focusRingClassName} block rounded-sm text-foreground wrap-anywhere`}
                  >
                    <span className="block text-sm text-muted-foreground">{label}</span>
                    <span className="font-medium underline underline-offset-4">{article.title}</span>
                  </Link>
                </li>
              ) : null
            )}
          </ul>
        </nav>
      )}
      {otherArticles.length > 0 && (
        <section aria-labelledby="magazine-author-reading-title" className="min-w-0 border-t border-border pt-5">
          <h2 id="magazine-author-reading-title" className="text-lg font-semibold text-foreground">
            {t('authorArticles')}
          </h2>
          <ul className="mt-3 grid gap-3">
            {otherArticles.map(article => (
              <li key={article.slug}>
                <Link href={articleHref(article)} className={linkClassName}>
                  {article.title}
                </Link>
              </li>
            ))}
          </ul>
          {hasMoreArticles && (
            <Link
              href={{ pathname: '/magazines', query: { author: authorId } }}
              className={`mt-4 inline-block font-semibold ${linkClassName}`}
            >
              {t('allAuthorArticles')}
            </Link>
          )}
        </section>
      )}
    </>
  );
}
