import { gql } from '@apollo/client';
import { getLocalizedTag, TagProductSection } from '@darun/products-shell';
import { Layout } from '@darun/ui-layout';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { buildListPageMetadata } from '../../../../lib/seo/metadata';
import { normalizeLocale, publicPath, type PublicLocale } from '../../../../lib/seo/url';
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
  const name = getLocalizedTag(tag.name, locale);
  return buildListPageMetadata({
    locale,
    name,
    description:
      locale === 'en'
        ? `Services tagged ${name} on Darun. Explore their features and alternatives.`
        : `‘${name}’ 태그가 붙은 서비스의 특징과 대안을 확인해보세요.`,
    pathname: `/tags/${encodeURIComponent(tag.id)}`,
  });
}

export default async function TagPage({ params }: Props) {
  const { id, locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const tag = await requireTag(id, locale);
  if (tag.id !== id) redirect(publicPath(locale, `/tags/${encodeURIComponent(tag.id)}`));

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <TagProductSection id={tag.id} label={getLocalizedTag(tag.name, locale)} />
      </main>
    </Layout>
  );
}
