import { ApolloClient, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import type * as GraphQL from 'graphql';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Page, { generateMetadata } from '../app/[locale]/products/[slug]/alternatives/page';

const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock('../app/getServerClient', () => ({ getClient }));
vi.mock('@darun/pages-shell', () => ({
  ProductAlternativePage: ({ migrationView }: { migrationView: boolean }) =>
    migrationView ? 'Migration' : 'Recommendations',
}));

it('opens migration routes even when automatic recommendations fail', async () => {
  const { buildSchema } = createRequire(import.meta.url)('graphql') as typeof GraphQL;
  const schema = buildSchema(readFileSync(new URL('../../graphql-api/schema.graphql', import.meta.url), 'utf8'));
  const rootValue = {
    productBySlug: {
      id: 'docs',
      name: 'Docs',
      summary: 'Notes',
      logoUrl: '',
      tags: [],
      alternativeDetails: () => {
        throw new Error('recommendations unavailable');
      },
    },
  };
  getClient.mockReturnValue(
    new ApolloClient({ cache: new InMemoryCache(), link: new SchemaLink({ schema, validate: true, rootValue }) })
  );
  const params = Promise.resolve({ locale: 'ko', slug: 'docs' });
  const direct = { params, searchParams: Promise.resolve({ view: 'migration' }) };
  const metadata = await generateMetadata({ params });
  expect(metadata.title).toContain('Docs');
  expect(metadata.robots).toBeUndefined();
  expect(renderToStaticMarkup(await Page({ params }))).toContain('Recommendations');
  expect((await generateMetadata(direct)).title).toContain('Docs');
  expect(renderToStaticMarkup(await Page(direct))).toContain('Migration');
  expect((await generateMetadata(direct)).robots).toMatchObject({ index: false });
  getClient.mockReturnValue(
    new ApolloClient({
      cache: new InMemoryCache(),
      link: new SchemaLink({
        schema,
        validate: true,
        rootValue: { productBySlug: { ...rootValue.productBySlug, alternativeDetails: [] } },
      }),
    })
  );
  expect((await generateMetadata({ params })).robots).toMatchObject({ index: false });
  getClient.mockReturnValue(
    new ApolloClient({
      cache: new InMemoryCache(),
      link: new SchemaLink({
        schema,
        validate: true,
        rootValue: {
          productBySlug: () => {
            throw new Error('product unavailable');
          },
        },
      }),
    })
  );
  await expect(Page({ params })).rejects.toThrow('product unavailable');
});
