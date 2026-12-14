'use client';

import { AlternativeProductSection, CompareTray } from '@darun/products-shell';
import { Breadcrumb, ContentArea, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';

export const ProductAlternativePage = ({
  params: { slug },
  productName,
  alternativeSnapshot,
}: {
  params: { slug: string };
  productName: string;
  alternativeSnapshot?: string;
}) => {
  const locale = useLocale();
  const t = useTranslations('Alternative');

  return (
    <Layout>
      <main className="flex w-full flex-col">
        <ContentArea className="flex flex-col gap-6 pt-5 pb-16 sm:pt-6 md:gap-8 md:pt-8 md:pb-24">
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
          <AlternativeProductSection slug={slug} alternativeSnapshot={alternativeSnapshot} />
        </ContentArea>
        <CompareTray />
      </main>
    </Layout>
  );
};
