import { gql } from '@apollo/client';
import { Breadcrumb, ContentArea, PageHeading, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { buildListPageMetadata, SITE_COPY } from '../../../lib/seo/metadata';
import { normalizeLocale, publicPath } from '../../../lib/seo/url';
import { getClient } from '../../getServerClient';
import { CategoryDirectory, type DirectoryCategory } from './CategoryDirectory';
import { sortCategories } from './sortCategories';

const categoriesQuery = gql`
  query PublicProductCategoriesOnDirectory {
    publicProductCategories {
      id
      slug
      labelKo
      labelEn
    }
  }
`;

const directoryQueryFields = new Set(['publicProductCategories']);

type Props = Readonly<{ params: Promise<{ locale: string }> }>;

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'categoryDirectory' });
  return buildListPageMetadata({
    locale,
    name: t('title'),
    description: SITE_COPY[locale].categoriesDescription,
    pathname: '/categories',
  });
}

export default async function CategoriesPage({ params }: Props) {
  const locale = normalizeLocale((await params).locale);
  const [t, common, { data }] = await Promise.all([
    getTranslations({ locale, namespace: 'categoryDirectory' }),
    getTranslations({ locale, namespace: 'Common' }),
    getClient({ static: true })
      .query<{ publicProductCategories: DirectoryCategory[] }>({
        query: categoriesQuery,
        fetchPolicy: 'no-cache',
      })
      .catch((error: unknown) => {
        if (getMissingGraphQLFields(error, 'Query', directoryQueryFields)) {
          redirect(publicPath(locale, '/search/product'));
        }
        throw error;
      }),
  ]);
  if (!data) throw new Error('Missing public categories');

  return (
    <Layout>
      <ContentArea as="main" className={pageFrameClassName}>
        <Breadcrumb locale={locale} items={[{ label: common('home'), href: `/${locale}` }, { label: t('title') }]} />
        <PageHeading size="sm" title={t('title')} />
        <CategoryDirectory categories={sortCategories(data.publicProductCategories, locale)} />
      </ContentArea>
    </Layout>
  );
}
