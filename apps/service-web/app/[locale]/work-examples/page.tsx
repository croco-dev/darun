import {
  Breadcrumb,
  cn,
  ContentArea,
  EmptyState,
  focusRingClassName,
  PageHeading,
  SectionHeader,
  pageFrameClassName,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { graphql } from '../../../../../libs/__generated__/gql';
import { Link } from '../../../i18n/navigation';
import { linkButtonClassName } from '../../../lib/linkButtonClassName';
import { buildShareMetadata } from '../../../lib/seo/metadata';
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
const textLinkClassName = cn(
  focusRingClassName,
  'inline-flex min-h-10 max-w-full items-center rounded-md px-1 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground pointer-fine:min-h-0'
);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ type?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'WorkExamples' });
  const title = t('title');
  const description = t('intro');
  const alternates = buildAlternates({ locale, pathname });
  return {
    title,
    description,
    alternates,
    ...buildShareMetadata({ locale, title, description, url: alternates.canonical }),
  };
}

export default async function WorkExamplesPage({ params, searchParams }: Props) {
  const [{ locale: requestedLocale }, { type }] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(requestedLocale);
  const selectedType = types.find(value => value === type) ?? 'roadmap';
  const [t, common, { data, error }] = await Promise.all([
    getTranslations({ locale, namespace: 'WorkExamples' }),
    getTranslations({ locale, namespace: 'Common' }),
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
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <PageHeading size="sm" title={t('title')} subtitle={t('intro')} />
        <nav aria-label={t('chooseType')} className="flex flex-wrap gap-2">
          {types.map(value => (
            <Link
              key={value}
              href={{ pathname, query: { type: value } }}
              prefetch={false}
              aria-current={selectedType === value ? 'page' : undefined}
              className={linkButtonClassName(selectedType === value ? 'primary' : 'secondary')}
            >
              {t(value)}
            </Link>
          ))}
        </nav>
        <section aria-label={t(selectedType)} className="flex flex-col gap-4">
          <SectionHeader size="sm" title={t(selectedType)} />
          {!examples ? (
            <EmptyState
              tone="error"
              title={t('failed')}
              action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
            />
          ) : examples.length > 0 ? (
            <ul className="grid min-w-0 gap-4 sm:grid-cols-2">
              {examples.map(example => {
                const title = locale === 'en' ? example.titleEn : example.titleKo;
                const description = locale === 'en' ? example.descriptionEn : example.descriptionKo;
                return (
                  <li
                    key={example.id}
                    className="flex min-w-0 flex-col gap-3 rounded-card-lg border border-border bg-background p-4 shadow-card"
                  >
                    <h3 className="text-lg font-semibold wrap-anywhere text-foreground">{title}</h3>
                    <p className="flex-1 text-sm leading-relaxed wrap-anywhere text-muted-foreground">{description}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={example.exampleUrl}
                        className={linkButtonClassName()}
                        aria-label={t('actionLabel', { action: t('example'), title })}
                      >
                        {t('example')}
                      </a>
                      <Link
                        href={`/products/${encodeURIComponent(example.productSlug)}`}
                        prefetch={false}
                        className={textLinkClassName}
                      >
                        {t('product')} · {example.productName}
                      </Link>
                      {example.templateUrl && (
                        <a
                          href={example.templateUrl}
                          className={textLinkClassName}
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
            <EmptyState
              titleAs="p"
              title={t('empty')}
              action={
                <Link href="/search/product" className={linkButtonClassName()}>
                  {t('browseServices')}
                </Link>
              }
            />
          )}
        </section>
      </ContentArea>
    </Layout>
  );
}
