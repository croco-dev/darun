import {
  Breadcrumb,
  Button,
  cn,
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
import { buildShareMetadata } from '../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale, publicPath } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';
import { productsByFileFormat } from './query';

const actions = ['VIEW', 'EDIT', 'EXPORT'] as const;
const fieldClass = cn(
  'min-h-11 w-full rounded-lg border border-border bg-background px-3 text-foreground',
  focusRingClassName
);
const route = '/file-formats';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ extension?: string | string[]; action?: string | string[]; after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'FileFormats' });
  const title = t('title');
  const alternates = buildAlternates({ locale, pathname: route });
  return {
    title,
    alternates,
    ...buildShareMetadata({ locale, title, url: alternates.canonical }),
  };
}

export default async function FileFormatsPage({ params, searchParams }: Readonly<Props>) {
  const locale = normalizeLocale((await params).locale);
  const filters = await searchParams;
  const extension = typeof filters.extension === 'string' ? filters.extension.trim() : '';
  const action = actions.find(option => option === filters.action);
  const after =
    typeof filters.after === 'string' && /^[a-z0-9-]{1,26}$/i.test(filters.after) ? filters.after : undefined;
  const submitted = filters.extension !== undefined || filters.action !== undefined;
  const valid = /^\.?[a-z0-9]{1,16}$/i.test(extension) && action !== undefined;
  const [t, common, result] = await Promise.all([
    getTranslations({ locale, namespace: 'FileFormats' }),
    getTranslations({ locale, namespace: 'Common' }),
    valid
      ? getClient({ static: true }).query({
          query: productsByFileFormat,
          variables: { extension, action, after },
          fetchPolicy: 'no-cache',
          errorPolicy: 'all',
          context: { fetchOptions: { cache: 'no-store' } },
        })
      : null,
  ]);
  const page = result?.error ? undefined : result?.data?.productsByFileFormat;
  const emptyMessage = after ? 'emptyPage' : 'emptyAction';
  const invalid = submitted && !valid;

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <PageHeading size="sm" title={t('title')} subtitle={t('description')} />
        <form method="get" action={publicPath(locale, route)} className="flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 basis-36 gap-1 text-sm font-medium sm:max-w-56">
            {t('extension')}
            <input
              className={cn(fieldClass, invalid && 'border-destructive')}
              name="extension"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? 'file-format-invalid' : undefined}
              autoFocus={invalid}
              placeholder={t('placeholder')}
              defaultValue={extension.slice(0, 17)}
              maxLength={17}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label className="grid min-w-0 flex-1 basis-32 gap-1 text-sm font-medium sm:max-w-44">
            {t('action')}
            <select name="action" className={fieldClass} defaultValue={action ?? 'VIEW'}>
              {actions.map(option => (
                <option key={option} value={option}>
                  {t(option)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="contained" color="primary" className="min-h-11">
            {t('find')}
          </Button>
        </form>
        {invalid && (
          <p id="file-format-invalid" role="alert" className="text-sm font-medium text-destructive">
            {t(extension ? 'invalid' : 'required')}
          </p>
        )}
        {valid && !page && (
          <EmptyState
            tone="error"
            title={t('failed')}
            action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
          />
        )}
        {page &&
          (page.products.length === 0 ? (
            <EmptyState
              titleAs="p"
              title={t(page.formatKnown ? emptyMessage : 'unknownFormat')}
              action={
                <Button as="a" href={publicPath(locale, '/categories')} color="secondary" variant="shadow">
                  {t('browse')}
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {page.products.map(product => (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3">
                  <Link
                    className={cn(
                      focusRingClassName,
                      'inline-flex min-h-10 min-w-0 items-center break-all rounded-sm font-semibold underline underline-offset-4 pointer-fine:min-h-0'
                    )}
                    href={`/products/${encodeURIComponent(product.slug)}`}
                  >
                    {product.name}
                  </Link>
                  <a
                    className={cn(
                      focusRingClassName,
                      'inline-flex min-h-10 items-center rounded-sm text-sm text-muted-foreground underline underline-offset-4 pointer-fine:min-h-0'
                    )}
                    href={product.sourceUrl}
                  >
                    {t('source', { name: product.name })}
                  </a>
                </li>
              ))}
            </ul>
          ))}
        {page && (after || page.nextAfter) && (
          <div className="flex flex-wrap gap-2">
            {after && (
              <Link
                href={{ pathname: route, query: { extension, action } }}
                prefetch={false}
                className={linkButtonClassName()}
              >
                {t('firstPage')}
              </Link>
            )}
            {page.nextAfter && (
              <Link
                href={{ pathname: route, query: { extension, action, after: page.nextAfter } }}
                prefetch={false}
                className={linkButtonClassName()}
              >
                {t('nextPage')}
              </Link>
            )}
          </div>
        )}
      </ContentArea>
    </Layout>
  );
}
