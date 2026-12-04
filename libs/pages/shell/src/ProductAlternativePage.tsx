'use client';

import { AlternativeProductSection, CompareTray, FAQItem, FAQSection, ProductSummary } from '@darun/products-shell';
import { Breadcrumb, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';

export const ProductAlternativePage = ({
  params: { slug },
  productName,
  alternativeSnapshot,
  faqItems,
}: {
  params: { slug: string };
  productName: string;
  alternativeSnapshot?: string;
  faqItems?: FAQItem[];
}) => {
  const locale = useLocale();
  const t = useTranslations('Alternative');

  return (
    <Layout>
      <main className="flex w-full flex-col">
        <div className="relative overflow-hidden border-b border-dark-150/60 bg-gradient-to-b from-white via-surface-50 to-surface-100/40">
          <ContentArea className="relative z-10 flex flex-col gap-4 pt-5 pb-6 sm:gap-5 sm:pt-6 sm:pb-7 md:pt-8 md:pb-8">
            <Breadcrumb
              touchTarget
              data-testid="breadcrumb-alternatives"
              ariaLabel={locale === 'ko' ? '탐색 경로' : 'Breadcrumb'}
              items={[
                { label: t('breadcrumb.home'), href: `/${locale}` },
                { label: productName || slug, href: `/${locale}/products/${encodeURIComponent(slug)}` },
                { label: t('breadcrumb.alternatives'), ariaCurrent: 'page' },
              ]}
            />
            <ProductSummary slug={slug} infoLinkHref={`/${locale}/products/${encodeURIComponent(slug)}`} />
          </ContentArea>
        </div>
        <ContentArea className="flex flex-col gap-10 pt-6 pb-16 sm:gap-12 md:gap-14 md:pt-8 md:pb-24">
          <AlternativeProductSection slug={slug} alternativeSnapshot={alternativeSnapshot} />
          {faqItems && faqItems.length > 0 && <FAQSection items={faqItems} />}
        </ContentArea>
        <CompareTray />
      </main>
    </Layout>
  );
};
