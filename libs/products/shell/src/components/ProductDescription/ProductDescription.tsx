'use client';

import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';

import { EmptyState } from '@darun/ui';
import { type DescriptionSection, readDescriptionSections } from './descriptionSections';
import { useProductDescription } from './useProductDescription';

const DESCRIPTION_STYLES = `max-w-none text-muted-foreground break-words break-keep leading-relaxed [&>*:first-child]:mt-0 [&_h2:first-child]:mt-0 [&_h3:first-child]:mt-0 [&_p:first-child]:mt-0 [&_a]:font-semibold [&_figure]:my-5 [&_figure_img]:h-auto [&_figure_img]:max-w-full [&_figcaption]:mt-2 [&_figcaption]:text-sm [&_figcaption]:wrap-anywhere [&_figcaption_small]:block [&_figcaption_small]:text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-muted-foreground [&_blockquote]:my-5 [&_blockquote]:rounded-r-xl [&_blockquote]:border-l-4 [&_blockquote]:border-brown-500 [&_blockquote]:bg-muted/80 [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:italic [&_blockquote]:text-foreground [&_blockquote_p]:my-1 [&_br]:block [&_br]:content-[''] [&_br]:mb-1 [&_code]:font-[inherit] [&_code]:font-semibold [&_code]:text-foreground [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-lg sm:[&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h3]:mt-8 [&_h3]:mb-2 [&_h3]:text-base sm:[&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground [&_hr]:my-6 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-solid [&_hr]:border-border [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol>li]:my-1 [&_p]:my-2.5 [&_p]:leading-relaxed [&_p]:break-words [&_p.blank]:hidden [&_strong]:font-semibold [&_strong]:text-foreground [&_table]:my-5 [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs sm:[&_th]:text-sm [&_th]:font-semibold [&_th]:text-foreground [&_th]:break-words [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs sm:[&_td]:text-sm [&_td]:text-muted-foreground [&_td]:break-words [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1 [&_li]:break-words [&_em]:not-italic [&_em]:text-xs sm:[&_em]:text-sm [&_em]:font-medium [&_em]:text-muted-foreground [&_em]:tracking-tight`;

export function ProductDescriptionContent({
  description,
  emptyLabel,
}: {
  description?: string | null;
  emptyLabel: string;
}) {
  if (!description) {
    return <EmptyState size="inline" title={emptyLabel} />;
  }

  const sections = readDescriptionSections(description);

  const cardStyles: Record<DescriptionSection['type'], string> = {
    default: '',
    recommend:
      'my-5 border-l-2 border-success-border pl-4 first:mt-0 last:mb-0 [&_h2]:mt-0 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_p:last-child]:mb-0 [&_li]:my-1',
    regret:
      'my-5 border-l-2 border-warning-border pl-4 first:mt-0 last:mb-0 [&_h2]:mt-0 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_p:last-child]:mb-0 [&_li]:my-1',
  };

  return (
    <div className="max-w-3xl">
      <div className={DESCRIPTION_STYLES}>
        {sections.map((section, i) => {
          const sectionKey = `desc-section-${section.type}-${i}`;
          if (section.type === 'default') {
            return <div key={sectionKey} dangerouslySetInnerHTML={{ __html: section.html }} />;
          }
          return (
            <div key={sectionKey} data-highlight={section.type} className={cardStyles[section.type]}>
              <div dangerouslySetInnerHTML={{ __html: section.html }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const ProductDescription = bind(useProductDescription, ({ description }) => {
  const t = useTranslations('ProductDetail');
  return <ProductDescriptionContent description={description} emptyLabel={t('description.empty')} />;
});
