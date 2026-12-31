import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { print } from '@apollo/client/utilities';
import { ProductWithFeaturesOnProductAlternativeListDocument } from '@darun/provider-graphql';
import { NextIntlClientProvider } from 'next-intl';
import React, { act, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { serializeAlternativeDetails } from '../../utils/alternativeSnapshot';
import { AlternativeProductSection } from './AlternativeProductSection';
import { MigrationAlternatives } from './MigrationAlternatives';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const featureOperation = 'ProductWithFeaturesOnProductAlternativeList';
const messages = {
  Alternative: {
    more: { title: 'Alternatives' },
    section: { title: 'Alternatives' },
    migration: {
      title: 'Data migration',
      search: 'Search tools',
      searchLabel: 'Search for another service',
      pairTitle: 'Replacing another service too?',
      pairDescription: 'Pick it',
      noRoute: 'No verified transfer details',
      submit: 'Search',
      single: 'For {name}',
      common: '{first} and {second}',
      remove: 'Remove {name}',
      loading: 'Loading',
      exportFormat: 'Export',
      importFormat: 'Import',
      omissions: 'Missing',
      source: 'Source',
      checked: 'Checked {date}',
      none: 'No common tools',
      empty: 'No editor picks',
    },
    empty: {
      title: 'No alternatives',
      description: 'Explore the catalog',
      button: 'Search',
    },
    list: { feature: { title: 'Key features' }, reason: 'Reason', difference: 'Difference' },
  },
  ProductDetail: {
    sectionStatus: { error: 'Could not load recommendations', retry: 'Retry' },
    compareButton: { add: 'Add to comparison', compareWith: 'Compare', compareWithLabel: 'Compare {name}' },
  },
};

it('shows each shared target once and keeps the evidence on its own route', async () => {
  const route = (id: string, reason: string | null, migration: object | null = null) => ({
    __typename: 'ProductAlternative',
    product: { id, slug: id, name: id },
    reason,
    difference: null,
    migration,
  });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { other, paired } = operation.variables;
          observer.next({
            data:
              operation.operationName === 'MigrationSourceSearch'
                ? {
                    searchProducts: [
                      { id: 'b', slug: 'b', name: 'Notes' },
                      { id: 'x', slug: 'x', name: 'Photos' },
                    ],
                  }
                : {
                    first: {
                      name: 'Docs',
                      migrationAlternatives: [
                        route('archive', 'Keeps files', {
                          exportFormat: 'ZIP',
                          importFormat: 'Markdown',
                          omissions: 'Comments',
                          sourceUrl: 'https://example.org/docs',
                          checkedOn: '2026-02-28',
                        }),
                        route('solo', null),
                      ],
                    },
                    ...(paired && {
                      second: {
                        name: 'Notes',
                        migrationAlternatives: other === 'b' ? [route('archive', 'Tagging')] : [],
                      },
                    }),
                  },
          });
          observer.complete();
        })
    ),
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const choose = async (name: string) => {
    container.querySelector('input')!.value = name;
    await act(async () =>
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    );
    await act(async () =>
      [...container.querySelectorAll('button')].find(button => button.textContent === name)!.click()
    );
  };
  try {
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <ApolloProvider client={client}>
            <MigrationAlternatives slug="docs" />
          </ApolloProvider>
        </NextIntlClientProvider>
      )
    );
    expect(container.querySelectorAll('article')).toHaveLength(2);
    // A route without an editor's reason shows no empty reason box and says that no transfer is verified.
    expect(container.querySelectorAll('article')[1].querySelector('dl')).toBeNull();
    expect(container.querySelectorAll('article')[1].textContent).toContain('No verified transfer details');
    // The page heading already names the source service, so a single source is not repeated on each card.
    expect(container.querySelector('article h4')).toBeNull();
    await choose('Notes');
    expect(document.activeElement?.textContent).toBe('Remove Notes');
    expect(container.querySelectorAll('article')).toHaveLength(1);
    expect(container.querySelector('article a')?.getAttribute('href')).toBe('/en/products/archive?from=related');
    const [first, second] = container.querySelectorAll('article section');
    expect(first.querySelector('h4')?.textContent).toBe('Docs → archive');
    expect(second.querySelector('h4')?.textContent).toBe('Notes → archive');
    expect(first.textContent).toContain('Keeps files');
    const details = Object.fromEntries(
      [...first.querySelectorAll('dt')].map(term => [term.textContent, term.nextElementSibling?.textContent])
    );
    expect(details).toMatchObject({
      Export: 'ZIP',
      Import: 'Markdown',
      Missing: 'Comments',
      Source: 'Checked 2026-02-28',
    });
    expect(first.querySelector('a')?.getAttribute('href')).toBe('https://example.org/docs');
    expect(second.textContent).toContain('Tagging');
    // An unchecked migration leaves out the export details.
    expect(second.querySelectorAll('dl')).toHaveLength(1);
    expect(second.querySelector('a')).toBeNull();
    await act(async () => container.querySelector('button')!.click());
    expect(document.activeElement).toBe(container.querySelector('input'));
    await choose('Photos');
    expect(container.textContent).toContain('No common tools');
    expect(container.querySelector('article')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    client.stop();
  }
});

it.each([
  ['the read fails', true, true],
  ['no transfer details exist', false, false],
] as const)('decides whether to offer the data-transfer view when %s', async (_case, fails, offered) => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'ProductBySlugOnHasMigrationInfo' && fails) {
            observer.error(new Error('unavailable'));
            return;
          }
          observer.next({
            data: {
              productBySlug: { __typename: 'Product', id: 'docs', migrationAlternatives: [], alternativeDetails: [] },
            },
          });
          observer.complete();
        })
    ),
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <ApolloProvider client={client}>
            <Suspense>
              <AlternativeProductSection slug="docs" />
            </Suspense>
          </ApolloProvider>
        </NextIntlClientProvider>
      )
    );
    expect(container.textContent?.includes('Data migration')).toBe(offered);
  } finally {
    await act(async () => root.unmount());
    client.stop();
  }
});

it.each(['network', 'partial'])('keeps migration routes and cached data after a %s failure', async failure => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'ProductBySlugOnHasMigrationInfo') {
            observer.next({ data: { productBySlug: { id: 'docs', migrationAlternatives: [] } } });
            observer.complete();
          } else if (operation.operationName === featureOperation) {
            if (failure === 'network') observer.error(new Error('unavailable'));
            else {
              observer.next({ data: { productBySlug: null }, errors: [{ message: 'unavailable' }] });
              observer.complete();
            }
          } else {
            observer.next({ data: { first: { name: 'Docs', migrationAlternatives: [] } } });
            observer.complete();
          }
        })
    ),
  });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <ApolloProvider client={client}>
            <AlternativeProductSection
              slug="docs"
              migrationView
              alternativeSnapshot={failure === 'partial' ? '[]' : undefined}
            />
          </ApolloProvider>
        </NextIntlClientProvider>
      )
    );
    const cacheEntry = {
      query: ProductWithFeaturesOnProductAlternativeListDocument,
      variables: { slug: 'docs', locale: 'en' },
    };
    client.writeQuery({
      ...cacheEntry,
      data: {
        productBySlug: {
          id: 'docs',
          features: [],
          alternativeDetails: [
            {
              product: { id: 'a', name: 'A', slug: 'a', logoUrl: '', summary: '', features: [] },
              reason: null,
              difference: null,
            },
          ],
        },
      },
    });
    await act(async () => container.querySelectorAll('button')[0].click());
    expect(container.textContent).toContain('Could not load recommendations');
    expect(client.readQuery(cacheEntry)?.productBySlug?.id).toBe('docs');
    await act(async () => container.querySelectorAll('button')[1].click());
    expect(container.textContent).toContain('For Docs');
  } finally {
    await act(async () => root.unmount());
    client.stop();
  }
});

it.each([
  [0, 'en'],
  [1, 'ko'],
  [2, 'en'],
] as const)(
  'renders %i alternatives in %s from one feature-inclusive operation and reuses its cache',
  async (count, locale) => {
    const alternatives = Array.from({ length: count }, (_, index) => ({
      __typename: 'Product',
      id: `alternative-${index}`,
      slug: `alternative-${index}`,
      name: `${locale} product ${index}`,
      summary: `${locale} summary ${index}`,
      logoUrl: '/logo.svg',
      description: 'Unused body',
      features: [
        {
          __typename: 'Feature',
          id: `feature-${index}`,
          name: `${locale} feature ${index}`,
          summary: null,
        },
      ],
    })).reverse();
    let currentAlternatives = alternatives.map(product => ({
      __typename: 'ProductAlternative',
      product,
      reason: null as string | null,
      difference: null,
    }));
    const operations: {
      name: string | undefined;
      variables: Record<string, unknown>;
      query: string;
    }[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName === 'ProductBySlugOnHasMigrationInfo') {
              observer.next({
                data: { productBySlug: { __typename: 'Product', id: 'source', migrationAlternatives: [] } },
              });
              observer.complete();
              return;
            }
            operations.push({
              name: operation.operationName,
              variables: operation.variables,
              query: print(operation.query),
            });
            observer.next({
              data: {
                productBySlug: {
                  __typename: 'Product',
                  id: 'source',
                  alternativeDetails: currentAlternatives,
                },
              },
            });
            observer.complete();
          })
      ),
    });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const renderSection = (key: string) =>
      act(async () =>
        root.render(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
            <ApolloProvider client={client}>
              <Suspense fallback="Loading">
                <AlternativeProductSection
                  key={key}
                  slug="source"
                  alternativeSnapshot={serializeAlternativeDetails(currentAlternatives)}
                />
              </Suspense>
            </ApolloProvider>
          </NextIntlClientProvider>
        )
      );

    try {
      await renderSection('cold');
      expect(operations.map(operation => operation.name)).toEqual([featureOperation]);
      expect(operations[0].variables).toEqual({ slug: 'source', locale });
      expect(operations[0].query).toMatch(/\bfeatures\s*\{/);
      expect(operations[0].query).not.toMatch(/\bdescription\b/);
      expect(!!container.querySelector('[data-testid="alt-empty"]')).toBe(count === 0);
      const list = container.querySelector('[role="group"]');
      const links = [...(list?.querySelectorAll('a[href*="/products/"]') ?? [])];
      expect(links.map(link => link.getAttribute('href'))).toEqual(
        alternatives.map(product => `/${locale}/products/${product.slug}?from=related`)
      );
      for (const [index, product] of alternatives.entries()) {
        const card = list?.children[index];
        expect(card?.contains(links[index])).toBe(true);
        expect(card?.textContent).toContain(product.name);
        expect(card?.textContent).toContain(product.features[0].name);
      }
      // Without verified transfer details there is nothing to switch to.
      expect(container.textContent).not.toContain('Data migration');
      // Every alternative compares with the source service on its registered features.
      expect(container.querySelectorAll('[data-testid="compare-with-link"]')).toHaveLength(currentAlternatives.length);

      await renderSection('warm');
      expect(operations).toHaveLength(1);
      if (count > 0) {
        const example = '<example> Reason for choosing this product';
        currentAlternatives = [{ ...currentAlternatives[0], reason: example }, ...currentAlternatives.slice(1)];
        await renderSection('after-description-edit');
        expect(operations).toHaveLength(2);
        expect(container.querySelector('dl')?.textContent).toContain(example);
        expect(container.querySelector('example')).toBeNull();
        const removedProduct = currentAlternatives[0].product;
        currentAlternatives = currentAlternatives.slice(1);
        await renderSection('after-exclusion');
        expect(operations.map(operation => operation.name)).toEqual([
          featureOperation,
          featureOperation,
          featureOperation,
        ]);
        expect(container.textContent).not.toContain(removedProduct.name);
        expect(!!container.querySelector('[data-testid="alt-empty"]')).toBe(count === 1);
        expect(container.querySelectorAll('[data-testid="compare-with-link"]')).toHaveLength(
          currentAlternatives.length
        );
        await renderSection('after-exclusion-warm');
        expect(operations).toHaveLength(3);
      }
    } finally {
      await act(async () => root.unmount());
      client.stop();
      container.remove();
    }
  }
);
