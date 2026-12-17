'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { FlowMatchesDocument, MagazineMatchesDocument } from '@darun/provider-graphql';
import { Button, SectionHeader, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { magazineArticlePath } from '@darun/utils-router/paths';
import { useLocale } from 'next-intl';
import { Component, type ReactNode } from 'react';
import { OfficialUrlSearch } from '../components/SearchProductList/OfficialUrlSearch';
import { SearchProductResult } from './SearchProductResult';

gql`
  query MagazineMatches($query: String!) {
    searchMagazineTitles(query: $query) {
      slug
      title
    }
  }
`;

gql`
  query FlowMatches($query: String!) {
    visualFlows(query: $query, first: 3, titleOrCaptionOnly: true) {
      edges {
        node {
          id
          title
          matchedStep
          product {
            name
          }
        }
      }
    }
  }
`;

function Failure({ retry }: { retry: () => void }) {
  const ko = useLocale() === 'ko';
  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      {ko ? '검색 결과를 불러오지 못했습니다.' : 'Could not load results.'}
      <Button size="sm" variant="shadow" color="secondary" onClick={retry}>
        {ko ? '다시 시도' : 'Try again'}
      </Button>
    </div>
  );
}

class ProductBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Failure retry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}

function Matches({
  title,
  loading,
  error,
  retry,
  items,
}: {
  title: string;
  loading: boolean;
  error: unknown;
  retry: () => void;
  items: { href: string; label: string }[];
}) {
  if (!loading && !error && !items.length) return null;
  return (
    <section className="min-w-0 flex-1 space-y-2" aria-label={title} aria-busy={loading}>
      <SectionHeader size="sm" title={title} />
      {loading ? (
        <Skeleton className="h-12 w-full" />
      ) : error ? (
        <Failure retry={retry} />
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border">
          {items.map(item => (
            <li key={item.href}>
              <Link
                prefetch={false}
                className="block rounded-card px-4 py-3 text-sm font-medium wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                href={item.href}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ContentResults({ query }: { query: string }) {
  const locale = useLocale();
  const ko = locale === 'ko';
  const options = { variables: { query }, fetchPolicy: 'no-cache', ssr: false } as const;
  const magazines = useQuery(MagazineMatchesDocument, options);
  const flows = useQuery(FlowMatchesDocument, options);
  return (
    <div className="flex flex-col gap-5 empty:hidden md:flex-row">
      <Matches
        title={ko ? '매거진' : 'Magazines'}
        loading={magazines.loading}
        error={magazines.error}
        retry={() => void magazines.refetch()}
        items={
          magazines.data?.searchMagazineTitles.map(article => ({
            href: `/${locale}${magazineArticlePath(article.slug)}`,
            label: article.title,
          })) ?? []
        }
      />
      <Matches
        title={ko ? 'UX 플로' : 'UX flows'}
        loading={flows.loading}
        error={flows.error}
        retry={() => void flows.refetch()}
        items={
          flows.data?.visualFlows.edges.map(({ node }) => ({
            href: `https://visual.darun.io/flows/${encodeURIComponent(node.id)}${node.matchedStep ? `?step=${node.matchedStep}` : ''}`,
            label: [
              node.product.name,
              node.title,
              node.matchedStep && (ko ? `${node.matchedStep}단계` : `Step ${node.matchedStep}`),
            ]
              .filter(Boolean)
              .join(' · '),
          })) ?? []
        }
      />
    </div>
  );
}

export function SearchResults({ query }: { query: string }) {
  const locale = useLocale();
  const ko = locale === 'ko';
  if (/^https?:\/\//i.test(query)) return <OfficialUrlSearch key={query} initialUrl={query} />;
  return (
    <>
      {query.length > 100 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {ko
            ? '매거진과 UX 플로를 검색하려면 검색어를 100자 이하로 줄여 주세요.'
            : 'Use 100 characters or fewer to search magazines and UX flows.'}
        </p>
      ) : (
        <ContentResults query={query} />
      )}
      <section className="space-y-4">
        <SectionHeader size="sm" title={ko ? '서비스' : 'Services'} />
        <ProductBoundary key={JSON.stringify([query, locale])}>
          <SearchProductResult query={query} />
        </ProductBoundary>
      </section>
    </>
  );
}
