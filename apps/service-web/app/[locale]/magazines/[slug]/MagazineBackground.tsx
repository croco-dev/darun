import { cn, EmptyState, focusRingClassName } from '@darun/ui';
import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../../libs/__generated__/gql';
import { Link } from '../../../../i18n/navigation';
import { magazineArticlePath } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';
import { RefreshPageButton } from '../../RefreshPageButton';

const query = graphql(`
  query MagazineBackgroundOnArticle($slug: String!) {
    magazineBySlug(slug: $slug) {
      title
      prerequisites {
        concept
        slug
        title
      }
    }
  }
`);

async function readArticle(slug: string) {
  const result = await getClient({ static: true })
    .query({ query, variables: { slug }, fetchPolicy: 'no-cache' })
    .catch(() => null);
  return { failed: !result?.data, article: result?.data?.magazineBySlug };
}

export async function MagazineBackground({
  locale,
  slug,
  searchParams,
}: {
  locale: 'ko' | 'en';
  slug: string;
  searchParams?: Promise<{ fromArticle?: string | string[] }>;
}) {
  const from = (await searchParams)?.fromArticle;
  const origin =
    typeof from === 'string' && from && from !== slug && from.length <= 300 && Array.from(from).length <= 150
      ? from
      : null;
  const [current, source] = await Promise.all([readArticle(slug), origin ? readArticle(origin) : null]);
  const links = current.article?.prerequisites;
  const back = origin && source?.article?.prerequisites?.some(item => item.slug === slug) ? source.article : null;
  const failed = current.failed || source?.failed;
  if (!back && !links?.length && !failed) return null;
  const t = await getTranslations({ locale, namespace: 'Magazine.reading' });
  const reading = (back || !!links?.length) && (
    <aside
      id="background-reading"
      className="grid min-w-0 gap-3 rounded-card border border-border p-4 text-foreground [overflow-wrap:anywhere]"
    >
      {back && origin && (
        <Link
          href={magazineArticlePath(origin) + '#background-reading'}
          className={cn(
            focusRingClassName,
            'inline-flex min-h-10 items-center rounded-sm font-medium underline underline-offset-4 pointer-fine:min-h-0'
          )}
        >
          {t('returnToArticle')} · {back.title}
        </Link>
      )}
      {!!links?.length && (
        <>
          <h2 className="font-semibold">{t('background')}</h2>
          <ul className="grid gap-2">
            {links.map(item => (
              <li key={item.concept}>
                <Link
                  className={cn(
                    focusRingClassName,
                    'flex min-h-10 items-center rounded-sm py-1 underline underline-offset-4 pointer-fine:min-h-0'
                  )}
                  href={magazineArticlePath(item.slug) + '?fromArticle=' + encodeURIComponent(slug)}
                >
                  {item.concept} · {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
  if (!failed) return reading;
  return (
    <div className="grid min-w-0 gap-3">
      {reading}
      <EmptyState
        tone="error"
        title={[current.failed && t('backgroundFailed'), source?.failed && t('returnFailed')].filter(Boolean).join(' ')}
        action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
      />
    </div>
  );
}
