import { gql } from '@apollo/client';
import { getLocalizedTag, TagProductSection } from '@darun/products-shell';
import { Layout } from '@darun/ui-layout';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { buildAlternates, normalizeLocale, publicPath, type PublicLocale } from '../../../../lib/seo/url';
import { getClient } from '../../../getServerClient';

const tagQuery = gql`
  query PublicProductTagOnTagPage($id: ID!) {
    publicProductTag(id: $id) {
      id
      name
    }
  }
`;

const tagQueryFields = new Set(['publicProductTag']);

type Props = Readonly<{ params: Promise<{ id: string; locale: string }> }>;

export const dynamic = 'force-dynamic';

const requireTag = cache(async (id: string, locale: PublicLocale) => {
  const { data } = await getClient({ static: true })
    .query<{ publicProductTag: { id: string; name: string } | null }>({
      query: tagQuery,
      variables: { id },
      fetchPolicy: 'no-cache',
    })
    .catch((error: unknown) => {
      if (getMissingGraphQLFields(error, 'Query', tagQueryFields)) {
        redirect(publicPath(locale, '/search/product'));
      }
      throw error;
    });
  if (!data) throw new Error('Missing public tag response');
  if (!data.publicProductTag) notFound();
  return data.publicProductTag;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id, locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const tag = await requireTag(id, locale);
  return {
    title: getLocalizedTag(tag.name, locale),
    alternates: buildAlternates({ locale, pathname: `/tags/${encodeURIComponent(tag.id)}` }),
  };
}

export default async function TagPage({ params }: Props) {
  const { id, locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const tag = await requireTag(id, locale);
  if (tag.id !== id) redirect(publicPath(locale, `/tags/${encodeURIComponent(tag.id)}`));

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-gradient-to-b from-surface-50/60 via-white to-white">
        <TagProductSection id={tag.id} label={getLocalizedTag(tag.name, locale)} />
      </main>
    </Layout>
  );
}
