import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../../libs/__generated__/gql';
import { Link } from '../../../../i18n/navigation';
import { magazineArticlePath } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';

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
  return result?.data?.magazineBySlug;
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
  const [article, source] = await Promise.all([readArticle(slug), origin ? readArticle(origin) : null]);
  const links = article?.prerequisites;
  const back = origin && source?.prerequisites?.some(item => item.slug === slug) ? source : null;
  if (!back && !links?.length) return null;
  const t = await getTranslations({ locale, namespace: 'Magazine.reading' });
  return (
    <aside
      id="background-reading"
      className="grid min-w-0 gap-3 rounded-card border border-dark-150 p-4 text-dark-900 [overflow-wrap:anywhere]"
    >
      {back && origin && (
        <Link
          href={magazineArticlePath(origin) + '#background-reading'}
          className="font-medium underline underline-offset-4"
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
                  className="block py-1 underline underline-offset-4"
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
}
