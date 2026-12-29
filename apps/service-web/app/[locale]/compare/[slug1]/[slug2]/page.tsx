import { gql } from '@apollo/client';
import { compareProductHref, ComparisonOpened, getLocalizedTag } from '@darun/products-shell';
import {
  ArrowLeftRight,
  Breadcrumb,
  Button,
  Chip,
  cn,
  ContentArea,
  DisclosureMenu,
  disclosureMenuItemClassName,
  EmptyState,
  ExternalLink,
  focusRingClassName,
  LogoImage,
  PageHeading,
  pageFrameClassName,
  Skeleton,
} from '@darun/ui';
import { Layout, SUBMIT_FORM_URL } from '@darun/ui-layout';
import { Link, notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { cache, Suspense, use } from 'react';
import { comparisonFeatureRows, pairFeatures, type FeatureComparison } from '../../../../../lib/compare/featureRows';
import {
  readComparisonAlternatives,
  withFeaturesToCompare,
  type ComparisonAlternative,
} from '../../../../../lib/compare/readComparisonAlternatives';
import { readComparisonColumn, type ComparisonColumn } from '../../../../../lib/compare/readComparisonColumn';
import { readComparisonFeatures } from '../../../../../lib/compare/readComparisonFeatures';
import { NO_INDEX_ROBOTS } from '../../../../../lib/seo/indexability';
import { buildShareMetadata } from '../../../../../lib/seo/metadata';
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

// A previous address leads to the same service, so the services are told apart by id rather than by slug.
const isSameProduct = (product1: ProductData, product2?: ProductData) => product1.id === product2?.id;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const currentLocale = normalizeLocale(resolvedParams.locale);
  const data = await getCompareProducts(resolvedParams.slug1, resolvedParams.slug2, currentLocale);

  const name1 = data?.product1?.name ?? resolvedParams.slug1;
  const name2 = data?.product2?.name ?? resolvedParams.slug2;

  const isEn = currentLocale === 'en';
  let title = isEn ? `${name1} vs ${name2} Comparison - Darun` : `${name1} vs ${name2} 비교 - 다른`;
  let description = isEn
    ? `Compare ${name1} and ${name2} side-by-side on Darun.`
    : `두 서비스를 나란히 비교해보세요: ${name1}, ${name2}`;
  if (data?.product1 && isSameProduct(data.product1, data.product2)) {
    const t = await getTranslations({ locale: currentLocale, namespace: 'Compare' });
    title = `${t('same.title')} - ${isEn ? 'Darun' : '다른'}`;
    description = t('same.description', { name: name1 });
  }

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
    ...buildShareMetadata({ locale: currentLocale, title, description, url: alternates.canonical }),
  };
}

export default async function ComparePage({ params }: Props) {
  const resolvedParams = await params;
  const data = await getCompareProducts(
    resolvedParams.slug1,
    resolvedParams.slug2,
    normalizeLocale(resolvedParams.locale)
  );

  const locale = normalizeLocale(resolvedParams.locale);
  if (!data?.product1 && !data?.product2) return notFound();
  if (!data.product1 || !data.product2) {
    const known = (data.product1 ?? data.product2)!;
    const missingSlug = data.product1 ? resolvedParams.slug2 : resolvedParams.slug1;
    // The page repeats the missing slug, so only a slug-shaped value is shown; free text in the address stays a 404.
    if (missingSlug.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(missingSlug)) return notFound();
    return <PartnerlessComparison locale={locale} known={known} missingSlug={missingSlug} />;
  }
  if (isSameProduct(data.product1, data.product2))
    return <PartnerlessComparison locale={locale} known={data.product1} />;

  const { product1, product2 } = data;
  const client = getClient({ static: true });
  // Column details stream in after the table so a slow read never holds back the base comparison.
  const firstColumn = readComparisonColumn(client, product1.slug, locale);
  const secondColumn = readComparisonColumn(client, product2.slug, locale);
  const bothColumns = Promise.all([firstColumn, secondColumn]);
  const firstAlternatives = withFeaturesToCompare(
    readComparisonAlternatives(client, product1.slug, locale),
    secondColumn
  );
  const secondAlternatives = withFeaturesToCompare(
    readComparisonAlternatives(client, product2.slug, locale),
    firstColumn
  );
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
      alternatives: firstAlternatives,
      switchHref: (slug: string) => compareProductHref(locale, slug, product2.slug),
    },
    {
      id: 'compare-product-2',
      product: product2,
      column: secondColumn,
      alternatives: secondAlternatives,
      switchHref: (slug: string) => compareProductHref(locale, product1.slug, slug),
    },
  ] as const;
  const columnIds = [productColumns[0].id, productColumns[1].id] as const;
  const criterionFeatureIds = new Set(
    featureRows?.flatMap(row => [...row.left, ...row.right].map(feature => feature.id))
  );
  const [t, voteCountText] = await Promise.all([
    getTranslations({ locale, namespace: 'Compare' }),
    getTranslations({ locale, namespace: 'ProductDetail.voteCount' }),
  ]);
  const compareTitle = t('title', {
    name1: product1.name,
    name2: product2.name,
  });
  const comparisonHeadingId = 'comparison-heading';
  // A criterion row lists only features linked to it, so an empty side means unlinked, not missing.
  const unconfirmed = t('table.unconfirmed');
  // Decisions start from who each service suits, then features; overview, company and upvotes follow, and the dense
  // tag row stays folded.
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
      field: 'company',
      label: t('table.company'),
      values: [product1.ownedCompany?.name, product2.ownedCompany?.name],
    },
    {
      field: 'vote-count',
      label: t('table.voteCount'),
      values: [
        renderVoteCount(product1.voteCount, locale, voteCountText('unknown')),
        renderVoteCount(product2.voteCount, locale, voteCountText('unknown')),
      ],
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
        <ContentArea className={pageFrameClassName}>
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
            size="sm"
            id={comparisonHeadingId}
            tabIndex={-1}
            className="scroll-mt-36 md:scroll-mt-24"
            title={compareTitle}
            moreLink={
              <Button
                as="a"
                size="sm"
                color="secondary"
                variant="shadow"
                href={`/shortlist/${locale}?${new URLSearchParams({ first: product1.slug, second: product2.slug })}`}
              >
                {t('shortlist')}
              </Button>
            }
          />
          <table
            role="table"
            aria-label={t('tableLabel', { title: compareTitle })}
            className="block w-full rounded-card-xl border border-border bg-background shadow-card"
          >
            {/* Keep explicit roles because the grid layout overrides native table display. */}
            {/* The header stays in view while the rows scroll, so each column keeps its service name. On mobile the
                switch sheet opens inside it, so the header rises above the floating buttons meanwhile. */}
            <thead
              role="rowgroup"
              className="sticky top-0 z-20 block rounded-t-card-xl border-b border-border bg-muted p-3 max-sm:has-[[aria-expanded=true]]:z-50 sm:p-4 md:top-[69px] md:p-5"
            >
              <tr role="row" className="grid grid-cols-2">
                <td role="cell" className="sr-only" />
                {productColumns.map(({ id, product, column, alternatives, switchHref }) => (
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
                      className={`${focusRingClassName} group flex min-h-10 min-w-0 flex-wrap items-center gap-2 rounded-xl sm:gap-3`}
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
                        className="line-clamp-2 min-w-0 shrink grow basis-16 text-sm font-bold break-words break-keep text-foreground group-hover:underline sm:text-base"
                      >
                        {product.name}
                      </span>
                    </Link>
                    {/* Each action streams on its own, so a slow candidate lookup never holds back the official link. */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs font-medium text-muted-foreground empty:hidden sm:text-sm">
                      <Suspense fallback={null}>
                        <OfficialSiteLink
                          pending={column}
                          label={t('column.official')}
                          accessibleLabel={t('column.officialLabel', { name: product.name })}
                        />
                      </Suspense>
                      <Suspense fallback={null}>
                        <SwitchPartnerMenu
                          pending={alternatives}
                          excludedIds={excludedIds}
                          switchHref={switchHref}
                          label={t('column.switch')}
                          listLabel={t('column.switchList', { name: product.name })}
                        />
                      </Suspense>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block">
              <Suspense fallback={<FitRowsSkeleton />}>
                <FitRows
                  pending={bothColumns}
                  labels={{ recommend: t('table.recommend'), regret: t('table.regret') }}
                  emptyLabel={unconfirmed}
                  columnIds={columnIds}
                />
              </Suspense>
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
                    values={[
                      renderComparedFeatures(row.left, unconfirmed),
                      renderComparedFeatures(row.right, unconfirmed),
                    ]}
                  />
                ))
              )}
              <Suspense fallback={null}>
                <RegisteredFeatureRows
                  pending={bothColumns}
                  shownFeatureIds={criterionFeatureIds}
                  labels={{
                    unpaired: t(featureRows?.length ? 'table.otherFeatures' : 'table.features'),
                    oneSide: t('table.onlyOneSide'),
                    oneSideNote: t('table.onlyOneSideNote'),
                    same: t('table.sameFeatures'),
                    otherSame: t('table.otherSharedFeatures'),
                    shared: (name: string) => t('table.sharedFeature', { name }),
                    available: t('table.available'),
                    noFeatures: t('table.noFeatures'),
                    noOwnFeatures: t('table.noOwnFeatures'),
                    noOtherFeatures: t('table.noOtherFeatures'),
                  }}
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
                  emptyLabel={t('table.empty')}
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
          <ComparisonOpened />
          <Suspense fallback={null}>
            <ColumnStatus
              columns={bothColumns}
              alternatives={Promise.all([firstAlternatives, secondAlternatives])}
              messages={{
                all: t('column.unavailable'),
                details: t('column.detailsUnavailable'),
                alternatives: t('alternatives.unavailable'),
              }}
              action={<RefreshPageButton label={t('retry')} pendingLabel={t('retrying')} />}
            />
          </Suspense>
        </ContentArea>
      </main>
    </Layout>
  );
}

// A link that names one unknown service, or one service twice, still leads the known one to its own alternatives.
async function PartnerlessComparison({
  locale,
  known,
  missingSlug,
}: Readonly<{ locale: string; known: ProductData; missingSlug?: string }>) {
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace: 'Compare' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className={pageFrameClassName}>
          <Breadcrumb
            locale={locale}
            items={[
              { label: t('breadcrumb.home'), href: `/${locale}` },
              { label: t('breadcrumb.compare'), ariaCurrent: 'page' },
            ]}
          />
          <PageHeading size="sm" title={t(missingSlug ? 'missing.title' : 'same.title')} />
          <EmptyState
            title={
              missingSlug
                ? t('missing.description', { slug: safeDecode(missingSlug) })
                : t('same.description', { name: known.name })
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button as="a" href={`/${locale}/products/${encodeURIComponent(known.slug)}/alternatives`}>
                  {t('missing.alternatives', { name: known.name })}
                </Button>
                {missingSlug && (
                  <Button
                    as="a"
                    href={SUBMIT_FORM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    color="secondary"
                    variant="shadow"
                    aria-label={common('opensInNewTab', { label: t('missing.submit') })}
                  >
                    {t('missing.submit')}
                  </Button>
                )}
              </div>
            }
          />
        </ContentArea>
      </main>
    </Layout>
  );
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// A summary longer than this wraps past three lines in a half-width mobile column.
const LONG_TEXT_LENGTH = 90;

function isLongText(text: string | null | undefined) {
  return (text?.length ?? 0) > LONG_TEXT_LENGTH;
}

function OfficialSiteLink({
  pending,
  label,
  accessibleLabel,
}: Readonly<{ pending: Promise<ComparisonColumn | null>; label: string; accessibleLabel: string }>) {
  const officialUrl = use(pending)?.officialUrl;
  if (!officialUrl) return null;

  return (
    <a
      href={officialUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={accessibleLabel}
      className={cn(columnActionClassName, 'underline underline-offset-4')}
    >
      {label}
      <ExternalLink size={12} aria-hidden="true" className="shrink-0" />
    </a>
  );
}

function SwitchPartnerMenu({
  pending,
  excludedIds,
  switchHref,
  label,
  listLabel,
}: Readonly<{
  pending: Promise<ComparisonAlternative[] | null>;
  excludedIds: readonly string[];
  switchHref: (slug: string) => string;
  label: string;
  listLabel: string;
}>) {
  const choices = use(pending)?.filter(({ id }) => !excludedIds.includes(id)) ?? [];
  if (choices.length === 0) return null;

  return (
    // A floating list keeps the sticky header and both columns in place while choosing.
    <DisclosureMenu
      sheetOnMobile
      align="start"
      sheetTitle={listLabel}
      triggerClassName={columnActionClassName}
      trigger={
        <>
          <ArrowLeftRight size={12} aria-hidden="true" className="shrink-0" />
          {label}
        </>
      }
    >
      <ul aria-label={listLabel} className="flex flex-col gap-0.5">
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
                  <span className="line-clamp-1 text-xs font-normal text-muted-foreground">{alternative.summary}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </DisclosureMenu>
  );
}

// Who each service suits and where it falls short, taken from its published introduction.
// An introduction can say so under a heading we do not read, so an empty cell is unconfirmed rather than absent.
function FitRows({
  pending,
  labels,
  emptyLabel,
  columnIds,
}: Readonly<{
  pending: Promise<[ComparisonColumn | null, ComparisonColumn | null]>;
  labels: { recommend: string; regret: string };
  emptyLabel: string;
  columnIds: readonly [string, string];
}>) {
  const [first, second] = use(pending);
  // With one side unread, an empty cell would read as a service without drawbacks.
  if (!first || !second) return null;
  return (['recommend', 'regret'] as const)
    .filter(kind => first.fit[kind].length > 0 || second.fit[kind].length > 0)
    .map(kind => (
      <CompareRow
        key={kind}
        field={kind}
        label={labels[kind]}
        columnIds={columnIds}
        values={[renderPoints(first.fit[kind]), renderPoints(second.fit[kind])]}
        emptyLabel={emptyLabel}
      />
    ));
}

function FitRowsSkeleton() {
  return [0, 1].map(row => (
    <tr key={row} aria-hidden="true" className="grid grid-cols-2 gap-x-6 gap-y-3 border-b border-border p-4 md:p-5">
      <td className="col-span-2">
        <Skeleton className="h-4 w-20 rounded" />
      </td>
      {[0, 1].map(column => (
        <td key={column}>
          <Skeleton className="h-16 w-full rounded" />
        </td>
      ))}
    </tr>
  ));
}

function renderPoints(points: readonly string[]) {
  if (points.length === 0) return null;
  return (
    <ul className="list-disc space-y-1.5 pl-4 marker:text-muted-foreground">
      {points.map(point => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}

// Registered features that no comparison criterion already shows, so products without criteria still compare.
// Features with the same name or the same description share a row; the rest are listed under each service in one row.
function RegisteredFeatureRows({
  pending,
  shownFeatureIds,
  labels,
  columnIds,
}: Readonly<{
  pending: Promise<[ComparisonColumn | null, ComparisonColumn | null]>;
  shownFeatureIds: ReadonlySet<string>;
  labels: {
    unpaired: string;
    oneSide: string;
    oneSideNote: string;
    same: string;
    otherSame: string;
    available: string;
    noFeatures: string;
    noOwnFeatures: string;
    noOtherFeatures: string;
    shared: (name: string) => string;
  };
  columnIds: readonly [string, string];
}>) {
  const [first, second] = use(pending);
  // With one side unknown, an empty cell would read as a missing feature.
  if (!first || !second) return null;
  // Pair before leaving out shown features: one side of a pair may already appear under a criterion.
  const pairs = pairFeatures(first.features, second.features);
  const isUnshown = (feature: { id: string }) => !shownFeatureIds.has(feature.id);
  const shared = pairs.shared.filter(pair => isUnshown(pair.left) || isUnshown(pair.right));
  const leftOnly = pairs.leftOnly.filter(isUnshown);
  const rightOnly = pairs.rightOnly.filter(isUnshown);
  // The empty side of the row may still list features above it, under a criterion.
  const emptySide = leftOnly.length === 0 ? first : second;
  const emptyLabel = emptySide.features.length > 0 ? labels.noOtherFeatures : labels.noFeatures;
  const describe = (feature: { summary?: string | null }) => feature.summary || labels.available;
  // Two copies of the same sentence hold no difference, so those pairs are read once in a row of their own.
  const same = shared.filter(
    pair => pair.left.summary?.trim() && pair.left.summary.trim() === pair.right.summary?.trim()
  );
  const different = shared.filter(pair => !same.includes(pair));

  return (
    <>
      {(leftOnly.length > 0 || rightOnly.length > 0) && (
        <CompareRow
          field="registered-features"
          label={shared.length > 0 ? labels.oneSide : labels.unpaired}
          description={labels.oneSideNote}
          columnIds={columnIds}
          emptyLabel={shared.length > 0 ? labels.noOwnFeatures : emptyLabel}
          values={[renderRegisteredFeatures(leftOnly), renderRegisteredFeatures(rightOnly)]}
        />
      )}
      {different.map(pair => (
        <CompareRow
          key={pair.left.id}
          field={`shared-feature-${pair.left.id}`}
          label={labels.shared(pair.name)}
          columnIds={columnIds}
          values={[describe(pair.left), describe(pair.right)]}
        />
      ))}
      {same.length > 0 && (
        <CompareRow
          field="same-features"
          label={different.length > 0 ? labels.otherSame : labels.same}
          columnIds={columnIds}
          values={[null, null]}
          shared={renderComparedFeatures(
            same.map(pair => ({ ...pair.left, name: pair.name })),
            ''
          )}
        />
      )}
    </>
  );
}

function ColumnStatus({
  columns,
  alternatives,
  messages,
  action,
}: Readonly<{
  columns: Promise<[ComparisonColumn | null, ComparisonColumn | null]>;
  alternatives: Promise<[ComparisonAlternative[] | null, ComparisonAlternative[] | null]>;
  messages: { all: string; details: string; alternatives: string };
  action: React.ReactNode;
}>) {
  const detailsFailed = use(columns).includes(null);
  const alternativesFailed = use(alternatives).includes(null);
  if (!detailsFailed && !alternativesFailed) return null;
  const message =
    detailsFailed && alternativesFailed ? messages.all : detailsFailed ? messages.details : messages.alternatives;
  return <EmptyState tone="error" title={message} action={action} />;
}

const columnActionClassName = `${focusRingClassName} inline-flex min-h-10 items-center gap-1 rounded-md hover:text-foreground pointer-fine:min-h-6`;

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

function renderComparedFeatures(features: FeatureComparison['features'], unconfirmed: string) {
  if (!features.length) return <span className="text-muted-foreground">{unconfirmed}</span>;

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

// An unread count is shown as unknown, not zero. Counts are small, so neither side is marked as the winner.
function renderVoteCount(count: number | null, locale: string, unknownLabel: string) {
  if (count === null) {
    return (
      <span role="img" aria-label={unknownLabel} title={unknownLabel} className="text-muted-foreground">
        —
      </span>
    );
  }
  return <span className="tabular-nums">{count.toLocaleString(locale)}</span>;
}
