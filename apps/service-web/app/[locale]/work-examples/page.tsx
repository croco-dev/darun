import { ContentArea, EmptyState } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../libs/__generated__/gql';
import { Link } from '../../../i18n/navigation';
import { buildAlternates, normalizeLocale } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';

const publicExamplesQuery = graphql(`
  query PublicWorkExamplesOnDiscovery($kind: WorkExampleKind!) {
    publicWorkExamples(kind: $kind) {
      id
      titleKo
      titleEn
      descriptionKo
      descriptionEn
      exampleUrl
      templateUrl
      productSlug
      productName
    }
  }
`);

const pathname = '/work-examples';
const kinds = { roadmap: 'ROADMAP', 'contribution-guide': 'CONTRIBUTION_GUIDE' } as const;
const types = Object.keys(kinds) as (keyof typeof kinds)[];
const linkClass =
  'inline-flex min-h-11 max-w-full items-center rounded-lg px-3 text-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-dark-700';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ type?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'WorkExamples' });
  return { title: t('title'), description: t('intro'), alternates: buildAlternates({ locale, pathname }) };
}

export default async function WorkExamplesPage({ params, searchParams }: Props) {
  const [{ locale: requestedLocale }, { type }] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(requestedLocale);
  const selectedType = types.find(value => value === type) ?? 'roadmap';
  const [t, { data, error }] = await Promise.all([
    getTranslations({ locale, namespace: 'WorkExamples' }),
    getClient({ static: true }).query({
      query: publicExamplesQuery,
      variables: { kind: kinds[selectedType] },
      fetchPolicy: 'no-cache',
      errorPolicy: 'all',
      context: { fetchOptions: { cache: 'no-store' } },
    }),
  ]);
  const examples = error ? undefined : data?.publicWorkExamples;

  return (
    <Layout>
      <ContentArea as="main" className="flex flex-col gap-6 py-8 sm:py-12">
        <header className="space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-dark-900 sm:text-3xl">{t('title')}</h1>
          <p className="max-w-prose text-dark-700">{t('intro')}</p>
        </header>
        <nav aria-label={t('chooseType')} className="flex flex-wrap gap-2">
          {types.map(value => (
            <Link
              key={value}
              href={{ pathname, query: { type: value } }}
              prefetch={false}
              aria-current={selectedType === value ? 'page' : undefined}
              className={`${linkClass} border border-dark-150 aria-[current=page]:border-dark-900 aria-[current=page]:bg-surface-50 aria-[current=page]:underline`}
            >
              {t(value)}
            </Link>
          ))}
        </nav>
        <section aria-labelledby="work-example-type" className="flex flex-col gap-4">
          <h2 id="work-example-type" className="text-xl font-bold text-dark-900">
            {t(selectedType)}
          </h2>
          {!examples ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-dark-700">
              <p role="status">{t('failed')}</p>
              <RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />
            </div>
          ) : examples.length > 0 ? (
            <ul className="grid min-w-0 gap-4 sm:grid-cols-2">
              {examples.map(example => {
                const title = locale === 'en' ? example.titleEn : example.titleKo;
                const description = locale === 'en' ? example.descriptionEn : example.descriptionKo;
                return (
                  <li key={example.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-dark-150 p-4">
                    <h3 className="wrap-anywhere text-lg font-semibold text-dark-900">{title}</h3>
                    <p className="flex-1 text-sm leading-relaxed text-dark-700 wrap-anywhere">{description}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={example.exampleUrl}
                        className={`${linkClass} border border-dark-150`}
                        aria-label={t('actionLabel', { action: t('example'), title })}
                      >
                        {t('example')}
                      </a>
                      <Link
                        href={`/products/${encodeURIComponent(example.productSlug)}`}
                        prefetch={false}
                        className={`${linkClass} text-dark-700 underline`}
                      >
                        {t('product')} · {example.productName}
                      </Link>
                      {example.templateUrl && (
                        <a
                          href={example.templateUrl}
                          className={`${linkClass} text-dark-700 underline`}
                          aria-label={t('actionLabel', { action: t('template'), title })}
                        >
                          {t('template')}
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState titleAs="p" title={t('empty')} />
          )}
        </section>
      </ContentArea>
    </Layout>
  );
}
