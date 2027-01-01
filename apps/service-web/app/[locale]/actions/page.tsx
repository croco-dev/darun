import { getProductLinkLabel } from '@darun/products-shell/labels';
import {
  Breadcrumb,
  Button,
  ContentArea,
  EmptyState,
  focusRingClassName,
  PageHeading,
  pageFrameClassName,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';
import { linkButtonClassName } from '../../../lib/linkButtonClassName';
import { buildListPageMetadata, SITE_COPY } from '../../../lib/seo/metadata';
import { normalizeLocale } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';
import { productActionLinks } from './query';

const roles = ['documentation', 'download'] as const;
const pageSize = 24;
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ role?: string | string[]; after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'ActionDiscovery' });
  return buildListPageMetadata({
    locale,
    name: t('title'),
    description: SITE_COPY[locale].actionsDescription,
    pathname: '/actions',
  });
}

export default async function ActionDiscoveryPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const filters = await searchParams;
  const role = filters.role === 'download' ? 'download' : 'documentation';
  const after =
    typeof filters.after === 'string' && /^[a-z0-9-]{1,26}$/i.test(filters.after) ? filters.after : undefined;
  const [t, common, result] = await Promise.all([
    getTranslations({ locale, namespace: 'ActionDiscovery' }),
    getTranslations({ locale, namespace: 'Common' }),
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
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <PageHeading size="sm" title={t('title')} />
        <nav aria-label={t('choose')} className="flex flex-wrap gap-2">
          {roles.map(option => (
            <Link
              key={option}
              href={{ pathname: '/actions', query: { role: option } }}
              prefetch={false}
              aria-current={option === role ? 'page' : undefined}
              className={linkButtonClassName(option === role ? 'primary' : 'secondary')}
            >
              {t(option)}
            </Link>
          ))}
        </nav>
        {!page ? (
          <EmptyState
            tone="error"
            title={t('failed')}
            action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
          />
        ) : (
          <>
            {page.links.length === 0 ? (
              <EmptyState
                titleAs="p"
                title={t(after ? 'emptyPage' : 'empty')}
                action={
                  // A later empty page already links back to the first page below.
                  !after && (
                    <Button as={Link} href="/ranking" variant="shadow" color="secondary">
                      {t('browseRanking')}
                    </Button>
                  )
                }
              />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {page.links.map(link => {
                  const address = new URL(link.url).href;
                  const title = getProductLinkLabel(
                    { title: link.title, role, displayLink: address, link: address },
                    locale
                  );
                  return (
                    <li key={link.id} className="min-w-0">
                      <a
                        href={link.url}
                        className={`${focusRingClassName} flex h-full min-w-0 flex-col gap-1 rounded-card-lg border border-border p-4 hover:bg-muted`}
                      >
                        <span className="font-bold text-foreground wrap-anywhere">{link.productName}</span>
                        <span className="text-sm font-medium text-foreground wrap-anywhere">
                          {link.title.trim() ? t('labeledAction', { action: t(role), title }) : t(role)}
                        </span>
                        <bdi className="text-sm text-muted-foreground wrap-anywhere" dir="ltr">
                          {address}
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
                    className={linkButtonClassName()}
                  >
                    {t('firstPage')}
                  </Link>
                )}
                {page.nextAfter && (
                  <Link
                    href={{ pathname: '/actions', query: { role, after: page.nextAfter } }}
                    prefetch={false}
                    className={linkButtonClassName()}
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
