'use client';

import { AlternativeProductSection, CompareTray } from '@darun/products-shell';
import { Breadcrumb, ContentArea, PageHeading, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';

export const ProductAlternativePage = ({
  params: { slug },
  productName,
  alternativeSnapshot,
  migrationView = false,
}: {
  params: { slug: string };
  productName: string;
  alternativeSnapshot?: string;
  migrationView?: boolean;
}) => {
  const locale = useLocale();
  const t = useTranslations('Alternative');

  return (
    <Layout>
      <main className="flex w-full flex-col">
        <ContentArea className={pageFrameClassName}>
          <Breadcrumb
            data-testid="breadcrumb-alternatives"
            locale={locale}
            items={[
              { label: t('breadcrumb.home'), href: `/${locale}` },
              { label: productName || slug, href: `/${locale}/products/${encodeURIComponent(slug)}` },
              { label: t('breadcrumb.alternatives'), ariaCurrent: 'page' },
            ]}
          />
          <PageHeading size="sm" title={t('more.pageTitle', { name: productName || slug })} />
          <AlternativeProductSection
            key={`${slug}:${migrationView}`}
            slug={slug}
            alternativeSnapshot={alternativeSnapshot}
            migrationView={migrationView}
          />
        </ContentArea>
        <CompareTray />
      </main>
    </Layout>
  );
};
