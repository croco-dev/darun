'use client';

import { Button, Layers, SectionHeader } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { ProductAlternativeList } from '../../components/ProductAlternativeList';
import { useProductAlternativeList } from '../../components/ProductAlternativeList/useProductAlternativeList';

type AlternativeProductSectionProps = {
  slug: string;
  alternativeSnapshot?: string;
};

export const AlternativeProductSection = ({ slug, alternativeSnapshot }: AlternativeProductSectionProps) => {
  const t = useTranslations('Alternative');
  const { alternatives, locale } = useProductAlternativeList({ slug, alternativeSnapshot });

  if (!alternatives?.length) {
    return (
      <section className="flex flex-col gap-4 md:gap-5">
        <SectionHeader title={t('more.title')} subtitle={t('more.description')} />
        <div
          data-testid="alt-empty"
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-dark-200/80 bg-surface-50/50 px-6 py-14 text-center sm:py-16"
        >
          <div className="mb-4 flex h-14 w-14 select-none items-center justify-center rounded-2xl border border-dark-150 bg-surface-100 text-dark-500 shadow-2xs">
            <Layers size={24} className="shrink-0 stroke-[2]" aria-hidden="true" />
          </div>
          <p className="text-base font-extrabold text-dark-900 break-words [word-break:keep-all]">{t('empty.title')}</p>
          <p className="mt-1 max-w-sm text-sm text-dark-600 break-words [word-break:keep-all]">
            {t('empty.description')}
          </p>
          <Link
            href={`/${locale}/search/product`}
            className="mt-6 group inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
          >
            <Button
              as="span"
              variant="shadow"
              color="primary"
              size="md"
              className="active:scale-[0.98] motion-reduce:transform-none"
            >
              <span className="select-none whitespace-nowrap">{t('empty.button')}</span>
            </Button>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 md:gap-5">
      <SectionHeader title={t('more.title')} subtitle={t('more.description')} />
      <ProductAlternativeList.ViewComponent alternatives={alternatives} locale={locale} />
    </section>
  );
};
