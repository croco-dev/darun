import { Button, ContentArea, EmptyState } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';
import { buildAlternates, normalizeLocale } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';
import { FeatureDiscoveryProducts } from './FeatureDiscoveryProducts';
import { freeExportQuery, featureDiscoveryPageSize, productsByFeatureCriterion, publicFeatureCriteria } from './query';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ criterion?: string | string[]; usage?: string | string[]; after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'FeatureDiscovery' });
  return { title: t('title'), alternates: buildAlternates({ locale, pathname: '/feature-discovery' }) };
}

export default async function FeatureDiscoveryPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const { criterion, usage, after } = await searchParams;
  const client = getClient({ static: true });
  if (usage === 'free-export') {
    const [t, result] = await Promise.all([
      getTranslations({ locale, namespace: 'FeatureDiscovery' }),
      client.query({
        query: freeExportQuery,
        variables: { after: typeof after === 'string' ? after : null },
        fetchPolicy: 'no-cache',
        errorPolicy: 'all',
        context: { fetchOptions: { cache: 'no-store' } },
      }),
    ]);
    const page = result.error ? undefined : result.data?.productsWithFreeExport;
    return (
      <Layout>
        <ContentArea as="main" className="flex flex-col items-start gap-5 py-8 sm:py-12">
          <a href="?usage=all" className="text-sm underline underline-offset-4">
            {t('title')}
          </a>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-dark-900">{t('freeExport')}</h1>
            <p className="mt-2 text-dark-700">{t('verifiedOnly')}</p>
          </div>
          {!page ? (
            <>
              <p role="status">{t('failed')}</p>
              <RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />
            </>
          ) : page.products.length === 0 ? (
            <EmptyState titleAs="p" title={typeof after === 'string' && after ? t('noMore') : t('noVerified')} />
          ) : (
            <ul className="w-full divide-y divide-dark-150">
              {page.products.map(product => (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <Link
                    className="min-w-0 break-all font-bold underline underline-offset-4"
                    href={`/products/${encodeURIComponent(product.slug)}`}
                  >
                    {product.name}
                  </Link>
                  <div className="flex flex-wrap gap-3 text-sm text-dark-700">
                    <time dateTime={product.checkedOn}>{t('checkedOn', { date: product.checkedOn })}</time>
                    <a
                      className="underline underline-offset-4"
                      href={product.sourceUrl}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {t('source')}
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {page?.nextAfter && (
            <a className="underline" href={`?usage=free-export&after=${encodeURIComponent(page.nextAfter)}`}>
              {t('nextPage')}
            </a>
          )}
        </ContentArea>
      </Layout>
    );
  }
  const [t, result] = await Promise.all([
    getTranslations({ locale, namespace: 'FeatureDiscovery' }),
    client.query({ query: publicFeatureCriteria, fetchPolicy: 'no-cache', errorPolicy: 'all' }),
  ]);
  const criteria = result.error
    ? undefined
    : result.data?.publicFeatureCriteria
        .map(item => ({
          id: item.id,
          label: locale === 'ko' ? item.labelKo : item.labelEn,
          definition: locale === 'ko' ? item.definitionKo : item.definitionEn,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, locale));
  const selected = criteria?.find(item => item.id === criterion);
  const productsResult = selected
    ? await client.query({
        query: productsByFeatureCriterion,
        variables: { criterionId: selected.id, first: featureDiscoveryPageSize, locale },
        fetchPolicy: 'no-cache',
        errorPolicy: 'all',
      })
    : null;
  const products = productsResult?.error ? undefined : productsResult?.data?.productsByFeatureCriterion;
  const unavailable = criteria === undefined || (selected !== undefined && products === undefined);

  return (
    <Layout>
      <ContentArea as="main" className="flex flex-col gap-6 py-8 sm:py-12">
        <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 sm:text-3xl">{t('title')}</h1>
        <a href="?usage=free-export" className="self-start font-semibold underline underline-offset-4">
          {t('freeExport')}
        </a>
        {criteria && criteria.length > 0 && (
          <form className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-col gap-1 font-semibold text-dark-800">
              {t('choose')}
              <select
                name="criterion"
                key={selected?.id ?? 'none'}
                defaultValue={selected?.id ?? ''}
                required
                className="min-h-11 max-w-full rounded-lg border border-dark-150 bg-white px-3 text-sm focus-visible:ring-2 focus-visible:ring-dark-700"
              >
                <option value="" disabled>
                  {t('placeholder')}
                </option>
                {criteria.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="base">
              {t('showProducts')}
            </Button>
          </form>
        )}
        {criterion && !selected && !!criteria?.length && (
          <p role="status" className="text-sm text-dark-700">
            {t('noLongerAvailable')}
          </p>
        )}
        {unavailable ? (
          <div className="flex flex-col items-start gap-2">
            <p role="status">{t('failed')}</p>
            <RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />
          </div>
        ) : criteria?.length === 0 ? (
          <EmptyState titleAs="p" title={t('noCriteria')} />
        ) : selected && products ? (
          <section aria-labelledby="selected-criterion" className="flex flex-col gap-4">
            <div className="break-words">
              <h2 id="selected-criterion" className="text-xl font-bold text-dark-900">
                {selected.label}
              </h2>
              <p className="text-dark-700">{selected.definition}</p>
            </div>
            {products.products.length === 0 ? (
              <EmptyState titleAs="p" title={t('noProducts')} />
            ) : (
              <FeatureDiscoveryProducts
                key={selected.id}
                criterionId={selected.id}
                locale={locale}
                initialPage={products}
              />
            )}
          </section>
        ) : null}
      </ContentArea>
    </Layout>
  );
}
