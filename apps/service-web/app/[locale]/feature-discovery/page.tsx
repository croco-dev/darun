import { CompareTray } from '@darun/products-shell';
import {
  Breadcrumb,
  Button,
  cn,
  ContentArea,
  EmptyState,
  focusRingClassName,
  LinkChipGroup,
  PageHeading,
  pageFrameClassName,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';
import { buildListPageMetadata, SITE_COPY } from '../../../lib/seo/metadata';
import { normalizeLocale } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { RefreshPageButton } from '../RefreshPageButton';
import { FeatureDiscoveryProducts } from './FeatureDiscoveryProducts';
import { freeExportQuery, featureDiscoveryPageSize, productsByFeatureCriterion, publicFeatureCriteria } from './query';

const FREE_EXPORT = 'free-export';

function listLinkClassName(className?: string) {
  return cn(
    'inline-flex min-h-10 min-w-0 items-center rounded-md break-all underline underline-offset-4 pointer-fine:min-h-0',
    focusRingClassName,
    className
  );
}

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ criterion?: string | string[]; usage?: string | string[]; after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'FeatureDiscovery' });
  return buildListPageMetadata({
    locale,
    name: t('title'),
    description: SITE_COPY[locale].featureDiscoveryDescription,
    pathname: '/feature-discovery',
  });
}

// Every criterion and the verified free-export condition are chips in one group; choosing one shows its services at once.
export default async function FeatureDiscoveryPage({ params, searchParams }: Props) {
  const locale = normalizeLocale((await params).locale);
  const { criterion, usage, after } = await searchParams;
  const client = getClient({ static: true });
  const [t, common, criteriaResult] = await Promise.all([
    getTranslations({ locale, namespace: 'FeatureDiscovery' }),
    getTranslations({ locale, namespace: 'Common' }),
    client.query({ query: publicFeatureCriteria, fetchPolicy: 'no-cache', errorPolicy: 'all' }),
  ]);
  const criteria = criteriaResult.error
    ? undefined
    : criteriaResult.data?.publicFeatureCriteria
        .map(item => ({
          id: item.id,
          label: locale === 'ko' ? item.labelKo : item.labelEn,
          definition: locale === 'ko' ? item.definitionKo : item.definitionEn,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, locale));
  // Free export is the only condition left when editors have not published criteria.
  const freeExport = usage === FREE_EXPORT || (criteria?.length === 0 && criterion === undefined);
  const selected = freeExport ? undefined : criteria?.find(item => item.id === criterion);
  const freeExportAfter = typeof after === 'string' ? after : null;
  const [products, freeExportPage] = await Promise.all([
    selected ? readCriterionProducts(selected.id, locale) : null,
    freeExport ? readFreeExport(freeExportAfter) : null,
  ]);
  const basePath = `/${locale}/feature-discovery`;
  const chips = [
    { key: FREE_EXPORT, href: `${basePath}?usage=${FREE_EXPORT}`, label: t('freeExport'), current: freeExport },
    ...(criteria ?? []).map(item => ({
      key: item.id,
      href: `${basePath}?criterion=${encodeURIComponent(item.id)}`,
      label: item.label,
      current: item.id === selected?.id,
    })),
  ];

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <PageHeading size="sm" title={t('title')} />
        <LinkChipGroup label={t('criteria')} items={chips} />
        {freeExport && criteria === undefined && (
          <EmptyState
            tone="error"
            title={t('criteriaFailed')}
            action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
          />
        )}
        {freeExport ? (
          <FreeExportResults t={t} page={freeExportPage} after={freeExportAfter} />
        ) : (
          <CriterionResults
            t={t}
            locale={locale}
            criteria={criteria}
            selected={selected}
            products={products}
            requested={typeof criterion === 'string' ? criterion : undefined}
          />
        )}
      </ContentArea>
      <CompareTray compareHash={selected ? `#compare-field-feature-${encodeURIComponent(selected.id)}` : undefined} />
    </Layout>
  );
}

type Criterion = { id: string; label: string; definition: string };
type Translate = Awaited<ReturnType<typeof getTranslations<'FeatureDiscovery'>>>;
type CriterionProducts = Awaited<ReturnType<typeof readCriterionProducts>>;
type FreeExportPage = Awaited<ReturnType<typeof readFreeExport>>;

async function readCriterionProducts(criterionId: string, locale: 'ko' | 'en') {
  const result = await getClient({ static: true }).query({
    query: productsByFeatureCriterion,
    variables: { criterionId, first: featureDiscoveryPageSize, locale },
    fetchPolicy: 'no-cache',
    errorPolicy: 'all',
  });
  return result.error ? undefined : result.data?.productsByFeatureCriterion;
}

async function readFreeExport(after: string | null) {
  const result = await getClient({ static: true }).query({
    query: freeExportQuery,
    variables: { after },
    fetchPolicy: 'no-cache',
    errorPolicy: 'all',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  return result.error ? undefined : result.data?.productsWithFreeExport;
}

function CriterionResults({
  t,
  locale,
  criteria,
  selected,
  products,
  requested,
}: {
  t: Translate;
  locale: 'ko' | 'en';
  criteria: Criterion[] | undefined;
  selected: Criterion | undefined;
  products: CriterionProducts | null;
  requested: string | undefined;
}) {
  const rankingAction = (
    <Button as={Link} href="/ranking" variant="shadow" color="secondary">
      {t('browseRanking')}
    </Button>
  );

  if (criteria === undefined || (selected !== undefined && !products)) {
    return (
      <EmptyState
        tone="error"
        title={t('failed')}
        action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
      />
    );
  }
  if (criteria.length === 0) return <EmptyState titleAs="p" title={t('noCriteria')} action={rankingAction} />;
  if (!selected || !products) {
    return requested ? (
      <p role="status" className="text-sm text-muted-foreground">
        {t('noLongerAvailable')}
      </p>
    ) : null;
  }

  return (
    <section aria-labelledby="selected-criterion" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 break-words">
        <h2 id="selected-criterion" className="text-lg font-bold text-foreground sm:text-xl">
          {selected.label}
        </h2>
        <p className="text-sm text-muted-foreground">{selected.definition}</p>
      </div>
      {products.products.length === 0 ? (
        <EmptyState size="inline" title={t('noProducts')} action={rankingAction} />
      ) : (
        <FeatureDiscoveryProducts key={selected.id} criterionId={selected.id} locale={locale} initialPage={products} />
      )}
    </section>
  );
}

function FreeExportResults({ t, page, after }: { t: Translate; page: FreeExportPage | null; after: string | null }) {
  return (
    <section aria-labelledby="selected-criterion" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 break-words break-keep">
        <h2 id="selected-criterion" className="text-lg font-bold text-foreground sm:text-xl">
          {t('freeExport')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('verifiedOnly')}</p>
      </div>
      {!page ? (
        <EmptyState
          tone="error"
          title={t('freeExportFailed')}
          action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
        />
      ) : page.products.length === 0 ? (
        <EmptyState
          size="inline"
          title={after ? t('noMore') : t('noVerified')}
          action={
            <Button as={Link} href="/ranking" variant="shadow" color="secondary">
              {t('browseRanking')}
            </Button>
          }
        />
      ) : (
        <ul className="w-full divide-y divide-border border-y border-border">
          {page.products.map(product => (
            <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <Link
                className={listLinkClassName('font-semibold text-foreground')}
                href={`/products/${encodeURIComponent(product.slug)}?from=feature-discovery`}
              >
                {product.name}
              </Link>
              <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
                <time dateTime={product.checkedOn}>{t('checkedOn', { date: product.checkedOn })}</time>
                <a className={listLinkClassName()} href={product.sourceUrl} rel="noopener noreferrer" target="_blank">
                  {t('source')}
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      {page?.nextAfter && (
        <Button
          as="a"
          variant="shadow"
          color="secondary"
          href={`?usage=${FREE_EXPORT}&after=${encodeURIComponent(page.nextAfter)}`}
          className="self-start"
        >
          {t('nextPage')}
        </Button>
      )}
    </section>
  );
}
