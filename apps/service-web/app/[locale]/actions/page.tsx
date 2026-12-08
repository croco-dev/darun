import { ContentArea, EmptyState } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';
import { buildAlternates, normalizeLocale } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';
import { productActionLinks } from './query';

const roles = ['documentation', 'download'] as const;
const pageSize = 24;
const choices =
  'inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-dark-700';
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ role?: string | string[]; after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'ActionDiscovery' });
  return { title: t('title'), alternates: buildAlternates({ locale, pathname: '/actions' }) };
}

export default async function ActionDiscoveryPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const filters = await searchParams;
  const role = filters.role === 'download' ? 'download' : 'documentation';
  const after =
    typeof filters.after === 'string' && /^[a-z0-9-]{1,26}$/i.test(filters.after) ? filters.after : undefined;
  const [t, result] = await Promise.all([
    getTranslations({ locale, namespace: 'ActionDiscovery' }),
    getClient({ static: true }).query({
      query: productActionLinks,
      variables: { role, after, locale, first: pageSize },
      fetchPolicy: 'no-cache',
      errorPolicy: 'all',
    }),
  ]);
  const page = result.error ? undefined : result.data?.productActionLinks;

  return (
    <Layout>
      <ContentArea as="main" className="flex flex-col gap-6 py-8 sm:py-12">
        <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 sm:text-3xl">{t('title')}</h1>
        <nav aria-label={t('choose')} className="flex flex-wrap gap-2">
          {roles.map(option => (
            <Link
              key={option}
              href={{ pathname: '/actions', query: { role: option } }}
              prefetch={false}
              aria-current={option === role ? 'page' : undefined}
              className={`${choices} ${option === role ? 'bg-dark-900 text-white' : 'bg-surface-50 text-dark-800 hover:bg-surface-100'}`}
            >
              {t(option)}
            </Link>
          ))}
        </nav>
        {!page ? (
          <div className="flex flex-col items-start gap-2">
            <p role="status">{t('failed')}</p>
            <RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />
          </div>
        ) : (
          <>
            {page.links.length === 0 ? (
              <EmptyState titleAs="p" title={t(after ? 'emptyPage' : 'empty')} />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {page.links.map(link => {
                  const destination = new URL(link.url);
                  return (
                    <li key={link.id} className="min-w-0">
                      <a
                        href={link.url}
                        className="flex h-full min-w-0 flex-col gap-1 rounded-card-lg border border-dark-150 p-4 hover:bg-surface-50 focus-visible:ring-2 focus-visible:ring-dark-700"
                      >
                        <span className="font-bold text-dark-900 wrap-anywhere">{link.productName}</span>
                        <span className="text-sm font-medium text-dark-800 wrap-anywhere">
                          {link.title.trim() ? t('labeledAction', { action: t(role), title: link.title }) : t(role)}
                        </span>
                        <bdi className="text-sm text-dark-600 wrap-anywhere" dir="ltr">
                          {destination.href}
                        </bdi>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
            {(after || page.nextAfter) && (
              <div className="flex flex-wrap gap-2">
                {after && (
                  <Link
                    href={{ pathname: '/actions', query: { role } }}
                    prefetch={false}
                    className={`${choices} bg-surface-50 text-dark-800`}
                  >
                    {t('firstPage')}
                  </Link>
                )}
                {page.nextAfter && (
                  <Link
                    href={{ pathname: '/actions', query: { role, after: page.nextAfter } }}
                    prefetch={false}
                    className={`${choices} bg-surface-50 text-dark-800`}
                  >
                    {t('nextPage')}
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </ContentArea>
    </Layout>
  );
}
