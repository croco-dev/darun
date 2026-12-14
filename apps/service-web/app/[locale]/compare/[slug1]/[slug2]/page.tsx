import { gql } from '@apollo/client';
import {
  compareProductHref,
  DisclosureMenu,
  disclosureMenuItemClassName,
  getLocalizedTag,
} from '@darun/products-shell';
import {
  ArrowLeftRight,
  Breadcrumb,
  Chip,
  cn,
  ContentArea,
  EmptyState,
  ExternalLink,
  focusRingClassName,
  LogoImage,
  PageHeading,
} from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Link, notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { cache, Suspense, use } from 'react';
import { comparisonFeatureRows, type FeatureComparison } from '../../../../../lib/compare/featureRows';
import { readComparisonColumn, type ComparisonColumn } from '../../../../../lib/compare/readComparisonColumn';
import { readComparisonFeatures } from '../../../../../lib/compare/readComparisonFeatures';
import { NO_INDEX_ROBOTS } from '../../../../../lib/seo/indexability';
import { getOgLocale, getSiteName } from '../../../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale } from '../../../../../lib/seo/url';
import { getClient } from '../../../../getServerClient';
import { RefreshPageButton } from '../../../RefreshPageButton';
import { CompareRow } from './CompareRow';
import { FeatureComparisonAnchor } from './FeatureComparisonAnchor';

const productsQuery = gql`
  query ProductsForCompare($slug1: String!, $slug2: String!, $locale: String!) {
    product1: productBySlug(slug: $slug1, locale: $locale) {
      id
      name
      slug
      summary
      logoUrl
      voteCount
      tags {
        id
        name
      }
      ownedCompany {
        name
      }
    }
    product2: productBySlug(slug: $slug2, locale: $locale) {
      id
      name
      slug
      summary
      logoUrl
      voteCount
      tags {
        id
        name
      }
      ownedCompany {
        name
      }
    }
  }
`;

type ProductData = {
  id: string;
  name: string;
  slug: string;
  summary?: string | null;
  logoUrl?: string | null;
  voteCount: number | null;
  tags: { id: string; name: string }[];
  ownedCompany?: { name: string };
};

type Props = {
  params: Promise<{ locale: string; slug1: string; slug2: string }>;
};

const getCompareProducts = cache(async (slug1: string, slug2: string, locale: string) => {
  const { data } = await getClient().query<{
    product1?: ProductData;
    product2?: ProductData;
  }>({
    query: productsQuery,
    variables: { slug1, slug2, locale },
  });
  return data;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const currentLocale = normalizeLocale(resolvedParams.locale);
  const data = await getCompareProducts(resolvedParams.slug1, resolvedParams.slug2, currentLocale);

  const name1 = data?.product1?.name ?? resolvedParams.slug1;
  const name2 = data?.product2?.name ?? resolvedParams.slug2;

  const title = currentLocale === 'en' ? `${name1} vs ${name2} Comparison - Darun` : `${name1} vs ${name2} 비교 - 다른`;
  const description =
    currentLocale === 'en'
      ? `Compare ${name1} and ${name2} side-by-side on Darun.`
      : `${name1}와 ${name2}를 나란히 비교해보세요.`;

  const alternates = buildAlternates({
    locale: currentLocale,
    pathname: `/compare/${encodeURIComponent(resolvedParams.slug1)}/${encodeURIComponent(resolvedParams.slug2)}`,
    includeMarkdownAlternate: true,
  });

  return {
    title,
    description,
    alternates,
    robots: NO_INDEX_ROBOTS,
    openGraph: {
      title,
      description,
      url: alternates.canonical,
      siteName: getSiteName(currentLocale),
      locale: getOgLocale(currentLocale),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function ComparePage({ params }: Props) {
  const resolvedParams = await params;
  const data = await getCompareProducts(
    resolvedParams.slug1,
    resolvedParams.slug2,
    normalizeLocale(resolvedParams.locale)
  );

  if (!data?.product1 || !data?.product2) {
    return notFound();
  }

  const { product1, product2 } = data;
  const locale = normalizeLocale(resolvedParams.locale);
  const client = getClient({ static: true });
  // Column details stream in after the table so a slow read never holds back the base comparison.
  const firstColumn = readComparisonColumn(client, product1.slug, locale);
  const secondColumn = readComparisonColumn(client, product2.slug, locale);
  const bothColumns = Promise.all([firstColumn, secondColumn]);
  const [firstFeatures, secondFeatures] = await readComparisonFeatures(
    client,
    resolvedParams.slug1,
    resolvedParams.slug2,
    locale
  );
  const featureRows = comparisonFeatureRows(firstFeatures, secondFeatures);
  const productColumns = [
    {
      id: 'compare-product-1',
      product: product1,
      column: firstColumn,
      switchHref: (slug: string) => compareProductHref(locale, slug, product2.slug),
    },
    {
      id: 'compare-product-2',
      product: product2,
      column: secondColumn,
      switchHref: (slug: string) => compareProductHref(locale, product1.slug, slug),
    },
  ] as const;
  const columnIds = [productColumns[0].id, productColumns[1].id] as const;
  const criterionFeatureIds = new Set(
    featureRows?.flatMap(row => [...row.left, ...row.right].map(feature => feature.id))
  );
  const t = await getTranslations({
    locale,
    namespace: 'Compare',
  });
  const compareTitle = t('title', {
    name1: product1.name,
    name2: product2.name,
  });
  const comparisonHeadingId = 'comparison-heading';
  const noFeature = t('table.noRegisteredFeature');
  // Decisions start from features; overview, upvotes and company follow, and the dense tag row stays folded.
  // Rows where neither product has a value carry no comparison, so they are left out.
  const trailingRows: Array<{
    field: string;
    label: string;
    values: readonly [React.ReactNode, React.ReactNode];
    fold?: 'clamp' | 'hidden';
  }> = [
    {
      field: 'summary',
      label: t('table.summary'),
      values: [product1.summary, product2.summary],
      fold: [product1.summary, product2.summary].some(isLongText) ? 'clamp' : undefined,
    },
    {
      field: 'vote-count',
      label: t('table.voteCount'),
      values: [
        renderVoteCount(product1.voteCount, product2.voteCount, locale),
        renderVoteCount(product2.voteCount, product1.voteCount, locale),
      ],
    },
    {
      field: 'company',
      label: t('table.company'),
      values: [product1.ownedCompany?.name, product2.ownedCompany?.name],
    },
    {
      field: 'tags',
      label: t('table.tags'),
      values: [renderTags(product1.tags, locale), renderTags(product2.tags, locale)],
      fold: 'hidden',
    },
  ];
  const visibleRows = trailingRows.filter(row => row.values.some(Boolean));
  const excludedIds = [product1.id, product2.id];

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <Breadcrumb
            data-testid="breadcrumb-compare"
            locale={locale}
            items={[
              {
                label: t('breadcrumb.home'),
                href: `/${locale}`,
              },
              {
                label: t('breadcrumb.compare'),
                ariaCurrent: 'page',
              },
            ]}
          />
          <PageHeading
            id={comparisonHeadingId}
            tabIndex={-1}
            className="scroll-mt-36 md:scroll-mt-24"
            title={t('heading')}
          />

          <table
            role="table"
            aria-label={t('tableLabel', { title: compareTitle })}
            className="block w-full rounded-card-xl border border-border bg-background shadow-card"
          >
            {/* Keep explicit roles because the grid layout overrides native table display. */}
            {/* The header stays in view while the rows scroll, so each column keeps its service name. */}
            <thead
              role="rowgroup"
              className="sticky top-0 z-20 block rounded-t-card-xl border-b border-border bg-muted p-3 sm:p-4 md:top-[69px] md:p-5"
            >
              <tr role="row" className="grid grid-cols-2">
                <td role="cell" className="sr-only" />
                {productColumns.map(({ id, product, column, switchHref }) => (
                  <th
                    key={id}
                    id={id}
                    role="columnheader"
                    scope="col"
                    aria-labelledby={`${id}-name`}
                    data-testid="compare-column"
                    className="min-w-0 text-left nth-2:border-r nth-2:border-border nth-2:pr-3 last:pl-3 md:nth-2:pr-5 md:last:pl-5"
                  >
                    <Link
                      href={`/${locale}/products/${encodeURIComponent(product.slug)}`}
                      className={`${focusRingClassName} group flex min-h-10 min-w-0 items-center gap-2 rounded-xl sm:gap-3`}
                    >
                      <LogoImage
                        src={product.logoUrl ?? undefined}
                        fallbackSrc="/images/default-product-icon.svg"
                        alt=""
                        aria-hidden="true"
                        width={48}
                        height={48}
                        className="h-9 w-9 shrink-0 rounded-xl border border-border bg-background object-contain p-1 shadow-2xs sm:h-12 sm:w-12"
                      />
                      <span
                        id={`${id}-name`}
                        className="line-clamp-2 text-sm font-bold break-words break-keep text-foreground group-hover:underline sm:text-base"
                      >
                        {product.name}
                      </span>
                    </Link>
                    <Suspense fallback={null}>
                      <ColumnActions
                        pending={column}
                        excludedIds={excludedIds}
                        switchHref={switchHref}
                        labels={{
                          official: t('column.official'),
                          officialLabel: t('column.officialLabel', { name: product.name }),
                          switch: t('column.switch'),
                          switchList: t('column.switchList', { name: product.name }),
                        }}
                      />
                    </Suspense>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block">
              {featureRows === null ? (
                <tr role="row" className="block border-b border-border p-4 md:p-5">
                  <td role="cell" className="block">
                    <EmptyState
                      tone="error"
                      title={t('table.featureComparisonUnavailable')}
                      action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
                    />
                  </td>
                </tr>
              ) : (
                featureRows.map(row => (
                  <CompareRow
                    key={row.criterionId}
                    field={`feature-${row.criterionId}`}
                    label={row.label}
                    description={row.definition}
                    columnIds={columnIds}
                    values={[renderComparedFeatures(row.left, noFeature), renderComparedFeatures(row.right, noFeature)]}
                  />
                ))
              )}
              <Suspense fallback={null}>
                <RegisteredFeaturesRow
                  pending={bothColumns}
                  shownFeatureIds={criterionFeatureIds}
                  label={t(featureRows?.length ? 'table.otherFeatures' : 'table.features')}
                  columnIds={columnIds}
                />
              </Suspense>
              {visibleRows.map(row => (
                <CompareRow
                  key={row.field}
                  field={row.field}
                  label={row.label}
                  columnIds={columnIds}
                  values={row.values}
                  fold={
                    row.fold && {
                      mode: row.fold,
                      openLabel: t(row.fold === 'clamp' ? 'table.expand' : 'table.show'),
                      closeLabel: t(row.fold === 'clamp' ? 'table.collapse' : 'table.hide'),
                    }
                  }
                />
              ))}
            </tbody>
          </table>
          <FeatureComparisonAnchor key={`${product1.id}:${product2.id}`} fallbackId={comparisonHeadingId} />
          <Suspense fallback={null}>
            <ColumnStatus pending={bothColumns} message={t('column.unavailable')} />
          </Suspense>
        </ContentArea>
      </main>
    </Layout>
  );
}

// A summary longer than this wraps past three lines in a half-width mobile column.
const LONG_TEXT_LENGTH = 90;

function isLongText(text: string | null | undefined) {
  return (text?.length ?? 0) > LONG_TEXT_LENGTH;
}

function ColumnActions({
  pending,
  excludedIds,
  switchHref,
  labels,
}: Readonly<{
  pending: Promise<ComparisonColumn | null>;
  excludedIds: readonly string[];
  switchHref: (slug: string) => string;
  labels: { official: string; officialLabel: string; switch: string; switchList: string };
}>) {
  const column = use(pending);
  if (!column) return null;
  const choices = column.alternatives.filter(({ id }) => !excludedIds.includes(id));
  if (!column.officialUrl && choices.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs font-medium text-muted-foreground sm:text-sm">
      {column.officialUrl && (
        <a
          href={column.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={labels.officialLabel}
          className={cn(columnActionClassName, 'underline underline-offset-4')}
        >
          {labels.official}
          <ExternalLink size={12} aria-hidden="true" className="shrink-0" />
        </a>
      )}
      {choices.length > 0 && (
        // A floating list keeps the sticky header and both columns in place while choosing.
        <DisclosureMenu
          sheetOnMobile
          align="start"
          sheetTitle={labels.switchList}
          triggerClassName={columnActionClassName}
          trigger={
            <>
              <ArrowLeftRight size={12} aria-hidden="true" className="shrink-0" />
              {labels.switch}
            </>
          }
        >
          <ul aria-label={labels.switchList} className="flex flex-col gap-0.5">
            {choices.map(alternative => (
              <li key={alternative.id}>
                <Link
                  href={switchHref(alternative.slug)}
                  prefetch={false}
                  className={cn(disclosureMenuItemClassName, 'items-start')}
                >
                  <LogoImage
                    src={alternative.logoUrl ?? undefined}
                    fallbackSrc="/images/default-product-icon.svg"
                    alt=""
                    aria-hidden="true"
                    width={32}
                    height={32}
                    className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-border bg-background object-contain p-0.5"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-foreground wrap-anywhere">{alternative.name}</span>
                    {alternative.summary && (
                      <span className="line-clamp-1 text-xs font-normal text-muted-foreground">
                        {alternative.summary}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </DisclosureMenu>
      )}
    </div>
  );
}

// Registered features that no comparison criterion already shows, so products without criteria still compare.
function RegisteredFeaturesRow({
  pending,
  shownFeatureIds,
  label,
  columnIds,
}: Readonly<{
  pending: Promise<[ComparisonColumn | null, ComparisonColumn | null]>;
  shownFeatureIds: ReadonlySet<string>;
  label: string;
  columnIds: readonly [string, string];
}>) {
  const [first, second] = use(pending);
  // With one side unknown, an empty cell would read as a missing feature.
  if (!first || !second) return null;
  const [left, right] = [first, second].map(column =>
    column.features.filter(feature => !shownFeatureIds.has(feature.id))
  );
  if (left.length === 0 && right.length === 0) return null;

  return (
    <CompareRow
      field="registered-features"
      label={label}
      columnIds={columnIds}
      values={[renderRegisteredFeatures(left), renderRegisteredFeatures(right)]}
    />
  );
}

function ColumnStatus({
  pending,
  message,
}: Readonly<{ pending: Promise<[ComparisonColumn | null, ComparisonColumn | null]>; message: string }>) {
  const [first, second] = use(pending);
  if (first && second) return null;
  return <EmptyState tone="error" title={message} />;
}

const columnActionClassName = `${focusRingClassName} inline-flex min-h-10 items-center gap-1 rounded-md hover:text-foreground pointer-fine:min-h-0`;

function renderTags(tags: ProductData['tags'] | undefined, locale: string) {
  if (!tags?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map(tag => (
        <Chip key={tag.id} color="filledGray" variant="square">
          {getLocalizedTag(tag.name, locale)}
        </Chip>
      ))}
    </div>
  );
}

function renderComparedFeatures(features: FeatureComparison['features'], noFeature: string) {
  if (!features.length) return <span className="text-muted-foreground">{noFeature}</span>;

  return (
    <ul className="space-y-2">
      {features.map(feature => (
        <li key={feature.id}>
          <strong className="font-semibold">{feature.name}</strong>
          {feature.summary && <p className="text-muted-foreground">{feature.summary}</p>}
        </li>
      ))}
    </ul>
  );
}

function renderRegisteredFeatures(features: FeatureComparison['features']) {
  return features.length > 0 ? renderComparedFeatures(features, '') : null;
}

// A missing count reads as zero, like a new service; the larger count is bold so the leader reads at a glance.
function renderVoteCount(count: number | null, other: number | null, locale: string) {
  const value = count ?? 0;
  return (
    <span className={cn('tabular-nums', value > (other ?? 0) && 'font-bold')}>{value.toLocaleString(locale)}</span>
  );
}
