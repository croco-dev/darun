import { gql } from '@apollo/client';
import { ProductVoteCount, compareProductHref, getLocalizedTag } from '@darun/products-shell';
import { Breadcrumb, Chip, ContentArea, LogoImage, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Link, notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { cache, Suspense } from 'react';
import { comparisonFeatureRows, type FeatureComparison } from '../../../../../lib/compare/featureRows';
import { readComparisonAlternatives } from '../../../../../lib/compare/readComparisonAlternatives';
import { readComparisonFeatures } from '../../../../../lib/compare/readComparisonFeatures';
import { NO_INDEX_ROBOTS } from '../../../../../lib/seo/indexability';
import { getOgLocale, getSiteName } from '../../../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale } from '../../../../../lib/seo/url';
import { getClient } from '../../../../getServerClient';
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
  const alternatives = readComparisonAlternatives(client, product1.slug, locale);
  const [firstFeatures, secondFeatures] = await readComparisonFeatures(
    client,
    resolvedParams.slug1,
    resolvedParams.slug2,
    locale
  );
  const featureRows = comparisonFeatureRows(firstFeatures, secondFeatures);
  const productColumns = [
    { id: 'compare-product-1', product: product1 },
    { id: 'compare-product-2', product: product2 },
  ] as const;
  const t = await getTranslations({
    locale,
    namespace: 'Compare',
  });
  const compareTitle = t('title', {
    name1: product1.name,
    name2: product2.name,
  });
  const comparisonHeadingId = 'comparison-heading';
  const isKo = locale === 'ko';
  // Rows where neither product has a value carry no comparison, so they are left out.
  const rows: Array<{ field: string; label: string; values: readonly [React.ReactNode, React.ReactNode] }> = [
    { field: 'summary', label: t('table.summary'), values: [product1.summary, product2.summary] },
    {
      field: 'company',
      label: t('table.company'),
      values: [product1.ownedCompany?.name, product2.ownedCompany?.name],
    },
    {
      field: 'vote-count',
      label: t('table.voteCount'),
      values: [
        <ProductVoteCount slug={product1.slug} count={product1.voteCount} />,
        <ProductVoteCount slug={product2.slug} count={product2.voteCount} />,
      ],
    },
    {
      field: 'tags',
      label: t('table.tags'),
      values: [renderTags(product1.tags, locale), renderTags(product2.tags, locale)],
    },
  ];
  const visibleRows = rows.filter(row => row.values.some(Boolean));

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-gradient-to-b from-surface-50/60 via-white to-white">
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <Breadcrumb
            touchTarget
            data-testid="breadcrumb-compare"
            ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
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
            role="group"
            aria-label={compareTitle}
            className="scroll-mt-36 md:scroll-mt-24"
            title={compareTitle}
          />

          <Suspense fallback={null}>
            <ComparisonAlternatives
              pending={alternatives}
              first={product1}
              currentPartnerId={product2.id}
              locale={locale}
            />
          </Suspense>

          <table
            role="table"
            aria-label={isKo ? `${compareTitle} - 상세 비교표` : `${compareTitle} - Detailed comparison`}
            className="block w-full overflow-hidden rounded-card-xl border border-border bg-background shadow-card"
          >
            {/* Keep explicit roles because the stacked layout overrides native table display. */}
            <thead role="rowgroup" className="block border-b border-border bg-muted p-3.5 sm:p-4 md:p-5">
              <tr role="row" className="grid grid-cols-2">
                <td role="cell" className="sr-only" />
                {productColumns.map(({ id, product }) => (
                  <th
                    key={id}
                    id={id}
                    role="columnheader"
                    scope="col"
                    data-testid="compare-column"
                    className="min-w-0 text-left nth-2:border-r nth-2:border-border nth-2:pr-3 last:pl-3 sm:nth-2:pr-4 sm:last:pl-4 md:nth-2:pr-5 md:last:pl-5"
                  >
                    <Link
                      href={`/${locale}/products/${encodeURIComponent(product.slug)}`}
                      className="group flex min-h-10 min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 sm:gap-3"
                    >
                      <LogoImage
                        src={product.logoUrl ?? undefined}
                        fallbackSrc="/images/default-product-icon.svg"
                        alt=""
                        aria-hidden="true"
                        width={48}
                        height={48}
                        className="h-10 w-10 shrink-0 rounded-xl border border-border bg-background object-contain p-1 shadow-2xs sm:h-12 sm:w-12"
                      />
                      <span className="line-clamp-2 text-sm font-bold text-foreground break-words [word-break:keep-all] group-hover:underline sm:text-base">
                        {product.name}
                      </span>
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block">
              {visibleRows.map(row => (
                <CompareRow
                  key={row.field}
                  field={row.field}
                  label={row.label}
                  columns={productColumns}
                  values={row.values}
                />
              ))}
              {featureRows?.map(row => (
                <CompareRow
                  key={row.criterionId}
                  field={`feature-${row.criterionId}`}
                  label={row.label}
                  description={row.definition}
                  columns={productColumns}
                  values={[
                    renderComparedFeatures(row.left, t('table.unconfirmedFeature')),
                    renderComparedFeatures(row.right, t('table.unconfirmedFeature')),
                  ]}
                />
              ))}
            </tbody>
          </table>
          <FeatureComparisonAnchor key={`${product1.id}:${product2.id}`} fallbackId={comparisonHeadingId} />
          {featureRows === null && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('table.featureComparisonUnavailable')}
            </p>
          )}
        </ContentArea>
      </main>
    </Layout>
  );
}

async function ComparisonAlternatives({
  pending,
  first,
  currentPartnerId,
  locale,
}: Readonly<{
  pending: ReturnType<typeof readComparisonAlternatives>;
  first: Pick<ProductData, 'id' | 'name' | 'slug'>;
  currentPartnerId: string;
  locale: string;
}>) {
  const alternatives = await pending;
  const choices = alternatives?.filter(({ id }) => id !== first.id && id !== currentPartnerId);
  if (choices?.length === 0) return null;

  const t = await getTranslations({ locale, namespace: 'Compare.alternatives' });
  if (!choices) {
    return <output className="block text-sm text-dark-600">{t('unavailable')}</output>;
  }

  return (
    <section
      aria-labelledby="compare-alternatives"
      className="rounded-card-lg border border-dark-150 bg-surface-100/70 px-4 py-3 sm:px-5"
    >
      <h2 id="compare-alternatives" className="text-sm font-semibold text-foreground">
        {t('heading', { name: first.name })}
      </h2>
      <ul className="mt-1 flex flex-wrap gap-x-4">
        {choices.map(alternative => (
          <li key={alternative.id} className="max-w-full">
            <Link
              href={compareProductHref(locale, first.slug, alternative.slug)}
              prefetch={false}
              className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-dark-900 underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {alternative.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CompareRow({
  field,
  label,
  description,
  columns,
  values,
}: {
  field: string;
  label: string;
  description?: string;
  columns: readonly { id: string; product: { name: string } }[];
  values: readonly [React.ReactNode, React.ReactNode];
}) {
  const rowHeaderId = `compare-field-${field}`;
  return (
    <tr
      role="row"
      className="grid grid-cols-1 gap-y-2 border-b border-border p-4 last:border-b-0 md:grid-cols-2 md:p-5"
    >
      <th
        id={rowHeaderId}
        tabIndex={field.startsWith('feature-') ? -1 : undefined}
        role="rowheader"
        scope="row"
        className="scroll-mt-36 break-words text-left text-xs font-bold tracking-tight text-muted-foreground [word-break:keep-all] target:text-foreground md:col-span-2 md:scroll-mt-24"
      >
        {label}
        {description && <span className="mt-1 block font-normal [overflow-wrap:anywhere]">{description}</span>}
      </th>
      {columns.map(({ id, product: { name } }, index) => (
        <td
          key={id}
          role="cell"
          headers={`${rowHeaderId} ${id}`}
          className="min-w-0 nth-2:md:border-r nth-2:md:border-border nth-2:md:pr-5 last:mt-1 last:border-t last:border-border last:pt-2.5 md:last:mt-0 md:last:border-t-0 md:last:pt-0 md:last:pl-5"
        >
          <span
            aria-hidden="true"
            className="mb-1.5 block w-fit max-w-full truncate rounded-md border border-border bg-muted px-2 py-0.5 text-2xs font-semibold text-muted-foreground select-none md:hidden"
          >
            {name}
          </span>
          <div
            className="text-sm leading-relaxed text-foreground [overflow-wrap:anywhere] [word-break:keep-all]"
            data-testid={`compare-row-${field}-${index + 1}`}
          >
            {values[index] || <span className="text-muted-foreground">—</span>}
          </div>
        </td>
      ))}
    </tr>
  );
}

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
          {feature.summary && <p>{feature.summary}</p>}
        </li>
      ))}
    </ul>
  );
}
