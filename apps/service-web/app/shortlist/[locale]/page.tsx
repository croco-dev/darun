import { gql } from '@apollo/client';
import { compareProductHref } from '@darun/products-shell';
import { focusRingClassName, Logo } from '@darun/ui';
import { getTranslations } from 'next-intl/server';
import { getClient } from '../../getServerClient';
import { Shortlist, type Candidate, type StartCandidates } from './Shortlist';

const candidatesQuery = gql`
  query ShortlistStartCandidates($first: String!, $second: String!, $locale: String!) {
    first: productBySlug(slug: $first, locale: $locale) {
      id
      slug
      name
      summary
      logoUrl
    }
    second: productBySlug(slug: $second, locale: $locale) {
      id
      slug
      name
      summary
      logoUrl
    }
  }
`;

type StartProduct = Candidate & { id: string };

// Only the two public services from the comparison are read here; the share token stays in the address fragment.
// A failed read is told apart from a missing service, so the reader can retry instead of starting over.
async function readStartCandidates(locale: string, first?: string, second?: string): Promise<StartCandidates> {
  if (typeof first !== 'string' || typeof second !== 'string') return null;
  const data = await getClient({ static: true })
    .query<{ first: StartProduct | null; second: StartProduct | null }>({
      query: candidatesQuery,
      variables: { first, second, locale },
    })
    .then(result => result.data)
    .catch(() => 'unavailable' as const);
  if (data === 'unavailable') return data;
  if (!data?.first || !data.second) return null;
  return data.first.id === data.second.id ? { same: data.first } : [data.first, data.second];
}

export default async function ShortlistPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ first?: string; second?: string }>;
}) {
  const { locale } = await params;
  const { first, second } = await searchParams;
  const [t, header, candidates] = await Promise.all([
    getTranslations({ locale, namespace: 'Shortlist' }),
    getTranslations({ locale, namespace: 'Layout.header' }),
    readStartCandidates(locale, first, second),
  ]);
  const backHref = Array.isArray(candidates)
    ? compareProductHref(locale, candidates[0].slug, candidates[1].slug)
    : `/${locale}`;
  return (
    <>
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-3">
          <a
            href={`/${locale}`}
            aria-label={header('homeLink')}
            className={`${focusRingClassName} block rounded-xl hover:opacity-80`}
          >
            <Logo size={32} title={header('logoTitle')} />
          </a>
          <a
            href={backHref}
            className={`${focusRingClassName} inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground`}
          >
            {t(Array.isArray(candidates) ? 'backToCompare' : 'backHome')}
          </a>
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-8 break-keep sm:py-12 [overflow-wrap:anywhere]">
        <title>{t('title')}</title>
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        <Shortlist candidates={candidates} startRequested={typeof first === 'string' || typeof second === 'string'} />
      </main>
    </>
  );
}
