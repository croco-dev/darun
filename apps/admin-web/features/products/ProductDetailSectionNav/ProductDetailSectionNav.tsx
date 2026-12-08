import { cn, focusRingClassName } from '@darun/ui';

export const productDetailSectionGroups = [
  {
    label: '콘텐츠',
    sections: [
      { id: 'product-content-review', label: '검토' },
      { id: 'product-edit-description', label: '설명' },
      { id: 'product-edit-features', label: '기능' },
      { id: 'product-edit-feature-research', label: '기능 재조사' },
    ],
  },
  {
    label: '분류',
    sections: [
      { id: 'product-edit-category', label: '카테고리' },
      { id: 'product-edit-tags', label: '태그' },
      { id: 'product-edit-company', label: '운영사' },
    ],
  },
  {
    label: '미디어',
    sections: [
      { id: 'product-edit-screenshots', label: '스크린샷' },
      { id: 'product-edit-flows', label: '플로' },
    ],
  },
  {
    label: '연결',
    sections: [
      { id: 'product-edit-links', label: '링크' },
      { id: 'product-edit-alternatives', label: '대안' },
    ],
  },
] as const;

export function ProductDetailSectionNav({ className }: { className?: string }) {
  return (
    <nav aria-label="상세 섹션 바로가기" className={className}>
      <ol className="flex gap-1 overflow-x-auto xl:flex-col xl:gap-4 xl:overflow-visible">
        {productDetailSectionGroups.map(group => (
          <li key={group.label} className="flex shrink-0 items-center gap-1 xl:flex-col xl:items-stretch">
            <span className="hidden px-2 text-xs font-semibold text-muted-foreground xl:block">{group.label}</span>
            <ol className="flex gap-1 xl:flex-col xl:gap-0">
              {group.sections.map(section => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className={cn(
                      'inline-flex min-h-10 items-center whitespace-nowrap rounded-lg px-2 text-sm text-foreground hover:bg-dark-100 xl:flex xl:min-h-8',
                      focusRingClassName
                    )}
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </nav>
  );
}
