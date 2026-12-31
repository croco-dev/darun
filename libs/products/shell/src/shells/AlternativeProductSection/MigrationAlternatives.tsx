'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import {
  MigrationCandidatesDocument,
  MigrationSourceSearchDocument,
  type MigrationRouteFragment,
  MigrationRouteFragmentDoc,
  useFragment,
} from '@darun/provider-graphql';
import { Button, EmptyState, focusRingClassName, LogoImage, SectionHeader } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { type Ref, useRef, useState } from 'react';
import { AlternativeDescription } from '../../components/AlternativeDescription';

gql`
  query MigrationSourceSearch($query: String!, $locale: String!) {
    searchProducts(query: $query, locale: $locale) {
      id
      slug
      name
    }
  }
  fragment MigrationRoute on ProductAlternative {
    product {
      id
      slug
      name
      summary
      logoUrl
    }
    reason
    difference
    migration {
      exportFormat
      importFormat
      omissions
      sourceUrl
      checkedOn
    }
  }
  query MigrationCandidates($slug: String!, $other: String!, $paired: Boolean!, $locale: String!) {
    first: productBySlug(slug: $slug, locale: $locale) {
      name
      migrationAlternatives {
        ...MigrationRoute
      }
    }
    second: productBySlug(slug: $other, locale: $locale) @include(if: $paired) {
      name
      migrationAlternatives {
        ...MigrationRoute
      }
    }
  }
`;

function RouteDetails({ from, route }: { from?: string; route: MigrationRouteFragment }) {
  const t = useTranslations('Alternative.migration');
  const { migration, reason, difference, product } = route;
  return (
    <section className="flex min-w-0 flex-col gap-3">
      {from && (
        <h4 className="text-sm font-semibold">
          {from} → {product.name}
        </h4>
      )}
      <AlternativeDescription reason={reason ?? null} difference={difference ?? null} />
      {migration ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {(['exportFormat', 'importFormat', 'omissions'] as const).map(field => (
            <div key={field} className="contents">
              <dt className="text-muted-foreground">{t(field)}</dt>
              <dd>{migration[field]}</dd>
            </div>
          ))}
          <div className="col-span-2 flex flex-wrap gap-2">
            <dt>
              <a className="underline" href={migration.sourceUrl} target="_blank" rel="noopener noreferrer">
                {t('source')}
              </a>
            </dt>
            <dd className="text-muted-foreground">{t('checked', { date: migration.checkedOn })}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">{t('noRoute')}</p>
      )}
    </section>
  );
}

function SourceSearch({
  slug,
  inputRef,
  onSelect,
}: {
  slug: string;
  inputRef: Ref<HTMLInputElement>;
  onSelect: (source: { slug: string; name: string }) => void;
}) {
  const t = useTranslations('Alternative.migration');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const { data, loading, error, refetch } = useQuery(MigrationSourceSearchDocument, {
    variables: { query, locale },
    skip: !query,
    fetchPolicy: 'no-cache',
  });
  const choices = data?.searchProducts.filter(product => product.slug !== slug);
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex max-w-xl gap-2"
        onSubmit={event => {
          event.preventDefault();
          const value = event.currentTarget.querySelector('input')!.value.trim();
          if (value && value === query) void refetch();
          else setQuery(value);
        }}
      >
        <input
          ref={inputRef}
          type="search"
          name="service"
          required
          aria-label={t('searchLabel')}
          placeholder={t('search')}
          onChange={() => setQuery('')}
          className={`${focusRingClassName} min-h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3.5 text-base placeholder:text-muted-foreground sm:text-sm`}
        />
        <Button type="submit" color="primary" variant="contained">
          {t('submit')}
        </Button>
      </form>
      {query && (
        <div aria-live="polite" className="flex flex-wrap gap-2 text-sm">
          {loading
            ? t('loading')
            : error
              ? t('error')
              : choices?.length
                ? choices.map(product => (
                    <Button
                      key={product.id}
                      type="button"
                      variant="shadow"
                      color="secondary"
                      onClick={() => onSelect(product)}
                    >
                      {product.name}
                    </Button>
                  ))
                : t('noResults')}
        </div>
      )}
    </div>
  );
}

export function MigrationAlternatives({ slug }: { slug: string }) {
  const t = useTranslations('Alternative.migration');
  const locale = useLocale();
  const [other, setOther] = useState<{ slug: string; name: string }>();
  const pairChanged = useRef(false);
  const changePair = (source?: { slug: string; name: string }) => {
    pairChanged.current = true;
    setOther(source);
  };
  // Choosing or removing a service replaces the pressed button, so focus moves to the control that takes its place.
  const focusAfterPairChange = (control: HTMLElement | null) => {
    if (!control || !pairChanged.current) return;
    pairChanged.current = false;
    control.focus();
  };
  const { data, loading, error, refetch } = useQuery(MigrationCandidatesDocument, {
    variables: { slug, other: other?.slug ?? '', paired: Boolean(other), locale },
    fetchPolicy: 'no-cache',
  });
  const first = data?.first;
  const second = data?.second;
  const primaryRoutes = useFragment(MigrationRouteFragmentDoc, first?.migrationAlternatives);
  const secondaryRoutes = useFragment(MigrationRouteFragmentDoc, second?.migrationAlternatives);
  const routes = new Map(secondaryRoutes?.map(route => [route.product.id, route]));
  const candidates = primaryRoutes?.filter(route => !other || routes.has(route.product.id));
  return (
    <section className="flex flex-col gap-4 [overflow-wrap:anywhere]" aria-label={t('title')}>
      {loading ? (
        <output>{t('loading')}</output>
      ) : error || !first || (other && !second) ? (
        <div role="alert">
          {t('error')}{' '}
          <Button type="button" variant="shadow" color="secondary" onClick={() => void refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : (
        <>
          <SectionHeader
            size="sm"
            aria-live="polite"
            title={second ? t('common', { first: first.name, second: second.name }) : t('single', { name: first.name })}
          />
          {candidates?.length ? (
            candidates.map(route => {
              const match = routes.get(route.product.id);
              return (
                <article
                  key={route.product.id}
                  className="flex flex-col gap-4 rounded-card-lg border border-border bg-background p-4 md:p-5"
                >
                  <div className="flex items-center gap-3">
                    <LogoImage
                      src={route.product.logoUrl}
                      fallbackSrc="/images/default-product-icon.svg"
                      fallbackLabel={route.product.name}
                      alt=""
                      aria-hidden
                      width={40}
                      height={40}
                      className="size-10 shrink-0 rounded-xl border border-border object-cover"
                    />
                    <div className="min-w-0">
                      <h3 className="font-semibold text-foreground">
                        <Link
                          className={`${focusRingClassName} rounded-md hover:underline`}
                          href={`/${locale}/products/${encodeURIComponent(route.product.slug)}?from=related`}
                        >
                          {route.product.name}
                        </Link>
                      </h3>
                      <p className="text-sm text-muted-foreground">{route.product.summary}</p>
                    </div>
                  </div>
                  <div className={second ? 'grid gap-5 md:grid-cols-2' : ''}>
                    <RouteDetails from={second ? first.name : undefined} route={route} />
                    {second && match && <RouteDetails from={second.name} route={match} />}
                  </div>
                </article>
              );
            })
          ) : (
            <EmptyState size="inline" title={other ? t('none') : t('empty')} />
          )}
        </>
      )}
      {other ? (
        <div>
          <Button
            ref={focusAfterPairChange}
            type="button"
            variant="shadow"
            color="secondary"
            onClick={() => changePair()}
          >
            {t('remove', { name: other.name })}
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-6">
          <SectionHeader size="sm" title={t('pairTitle')} />
          <p className="text-sm text-muted-foreground">{t('pairDescription')}</p>
          <SourceSearch slug={slug} inputRef={focusAfterPairChange} onSelect={changePair} />
        </div>
      )}
    </section>
  );
}
