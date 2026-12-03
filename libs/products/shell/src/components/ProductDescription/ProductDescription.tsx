'use client';

import { FileText } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import DOMPurify from 'isomorphic-dompurify';
import { useTranslations } from 'next-intl';

import { useProductDescription } from './useProductDescription';

const DESCRIPTION_STYLES = `max-w-none text-dark-700 break-words [word-break:keep-all] leading-relaxed [&>*:first-child]:mt-0 [&_h2:first-child]:mt-0 [&_h3:first-child]:mt-0 [&_p:first-child]:mt-0 [&_a]:font-semibold [&_figure]:my-5 [&_figure_img]:h-auto [&_figure_img]:max-w-full [&_figcaption]:mt-2 [&_figcaption]:text-sm [&_figcaption]:[overflow-wrap:anywhere] [&_figcaption_small]:block [&_figcaption_small]:text-dark-600 [&_a]:text-dark-900 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-dark-600 [&_blockquote]:my-5 [&_blockquote]:rounded-r-xl [&_blockquote]:border-l-4 [&_blockquote]:border-brown-500 [&_blockquote]:bg-surface-100/80 [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:italic [&_blockquote]:text-dark-800 [&_blockquote_p]:my-1 [&_br]:block [&_br]:content-[''] [&_br]:mb-1 [&_code]:rounded-md [&_code]:border [&_code]:border-dark-150 [&_code]:bg-surface-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.85em] [&_code]:font-mono [&_code]:font-medium [&_code]:text-dark-800 [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:text-lg sm:[&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-dark-900 [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-base sm:[&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-dark-900 [&_hr]:my-6 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-solid [&_hr]:border-dark-150 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol>li]:my-1 [&_p]:my-2.5 [&_p]:leading-relaxed [&_p]:break-words [&_p.blank]:hidden [&_strong]:font-semibold [&_strong]:text-dark-900 [&_table]:my-5 [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_th]:border [&_th]:border-dark-150 [&_th]:bg-surface-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs sm:[&_th]:text-sm [&_th]:font-semibold [&_th]:text-dark-900 [&_th]:break-words [&_td]:border [&_td]:border-dark-150 [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs sm:[&_td]:text-sm [&_td]:text-dark-700 [&_td]:break-words [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1 [&_li]:break-words [&_em]:not-italic [&_em]:text-xs sm:[&_em]:text-sm [&_em]:font-medium [&_em]:text-dark-500 [&_em]:tracking-tight`;

type Section = {
  type: 'default' | 'recommend' | 'regret';
  html: string;
};

const RECOMMEND_KEYWORDS = [
  '추천한다면',
  '장점',
  '추천 대상',
  '이런 분께 추천',
  '이런 분에게 추천',
  'Recommended if',
  'Who should use',
  'Best for',
  'Pros',
];
const REGRET_KEYWORDS = [
  '아쉽다면',
  '단점',
  '아쉬운 점',
  '유의할 점',
  'Limitations',
  'Drawbacks',
  'Cons',
  'Not recommended if',
  'Things to consider',
];

function classifySection(heading: Element): Section['type'] {
  const textHeading = heading.cloneNode(true) as Element;
  textHeading.querySelectorAll('br').forEach(br => br.replaceWith(' '));
  const trimmed = (textHeading.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (RECOMMEND_KEYWORDS.some(kw => trimmed.startsWith(kw.toLowerCase()))) return 'recommend';
  if (REGRET_KEYWORDS.some(kw => trimmed.startsWith(kw.toLowerCase()))) return 'regret';
  return 'default';
}

function splitIntoSections(content: DocumentFragment): Section[] {
  const sections: Section[] = [];
  let currentType: Section['type'] = 'default';
  const currentContent = content.ownerDocument.createElement('div');
  const flushSection = () => {
    if (currentContent.innerHTML.trim()) {
      sections.push({ type: currentType, html: currentContent.innerHTML });
    }
    currentContent.replaceChildren();
    currentType = 'default';
  };

  for (const node of Array.from(content.childNodes)) {
    const element = node.nodeType === 1 ? (node as Element) : null;
    if (element?.matches('section[data-description-section]')) {
      flushSection();
      const kind = element.getAttribute('data-description-section');
      const type = kind === 'recommend' ? 'recommend' : kind === 'caution' ? 'regret' : 'default';
      if (element.innerHTML.trim()) sections.push({ type, html: element.innerHTML });
      continue;
    }

    if (element?.matches('h2, h3')) {
      flushSection();
      currentType = classifySection(element);
    } else if (currentType !== 'default' && element?.matches('hr')) {
      flushSection();
    }

    currentContent.appendChild(node);

    // Close after the whole owning block, including any nested lists or headings.
    if (currentType !== 'default' && (element?.matches('ul, ol') || element?.querySelector('ul, ol'))) {
      flushSection();
    }
  }

  flushSection();
  return sections;
}

export function ProductDescriptionContent({
  description,
  emptyLabel,
}: {
  description?: string | null;
  emptyLabel: string;
}) {
  if (!description) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-dark-200/80 bg-surface-50/50 px-6 py-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-dark-150 bg-surface-100 text-dark-500 shadow-2xs">
          <FileText size={18} className="stroke-[2] shrink-0" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-dark-900 break-words [word-break:keep-all]">{emptyLabel}</p>
      </div>
    );
  }

  const sanitizedDescription = DOMPurify.sanitize(description, {
    RETURN_DOM_FRAGMENT: true,
  });
  const sections = splitIntoSections(sanitizedDescription);

  const cardStyles: Record<Section['type'], string> = {
    default: '',
    recommend:
      'my-5 rounded-xl border border-leaf-200/90 bg-leaf-50/40 p-4 sm:p-5 shadow-2xs first:mt-0 last:mb-0 [&_h2]:mt-0 [&_h2]:mb-2.5 [&_h2]:text-leaf-950 [&_h2]:text-base sm:[&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-leaf-950 [&_h3]:text-base sm:[&_h3]:text-lg [&_h3]:font-bold [&_p]:text-leaf-900/90 [&_p:last-child]:mb-0 [&_ul]:text-leaf-900/90 [&_li]:my-1.5',
    regret:
      'my-5 rounded-xl border border-yellow-200/90 bg-yellow-50/40 p-4 sm:p-5 shadow-2xs first:mt-0 last:mb-0 [&_h2]:mt-0 [&_h2]:mb-2.5 [&_h2]:text-yellow-900 [&_h2]:text-base sm:[&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-0 [&_h3]:mb-2 [&_h3]:text-yellow-900 [&_h3]:text-base sm:[&_h3]:text-lg [&_h3]:font-bold [&_p]:text-yellow-900/90 [&_p:last-child]:mb-0 [&_ul]:text-yellow-900/90 [&_li]:my-1.5',
  };

  return (
    <div className="rounded-card-lg border border-dark-150 bg-white p-5 shadow-card sm:p-6 md:p-8">
      <div className={DESCRIPTION_STYLES}>
        {sections.map((section, i) => {
          const sectionKey = `desc-section-${section.type}-${i}`;
          if (section.type === 'default') {
            return <div key={sectionKey} dangerouslySetInnerHTML={{ __html: section.html }} />;
          }
          return (
            <div key={sectionKey} className={cardStyles[section.type]}>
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
