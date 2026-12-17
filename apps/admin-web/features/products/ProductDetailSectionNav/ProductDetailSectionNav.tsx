import { cn, focusRingClassName } from '@darun/ui';

export const productDetailSections = [
  { id: 'product-edit-description', label: '소개' },
  { id: 'product-edit-features', label: '기능' },
  { id: 'product-edit-screenshots', label: '스크린샷' },
  { id: 'product-edit-flows', label: 'UX 플로' },
  { id: 'product-edit-links', label: '링크' },
  { id: 'product-edit-alternatives', label: '대안' },
  { id: 'product-edit-companions', label: '함께 쓰는 서비스' },
] as const;

export function ProductDetailSectionNav({ className }: { className?: string }) {
  return (
    <nav aria-label="상세 섹션 바로가기" className={className}>
      <ol className="flex gap-1 overflow-x-auto py-1.5">
        {productDetailSections.map(section => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              className={cn(
                'inline-flex min-h-10 xl:min-h-9 items-center whitespace-nowrap rounded-lg px-2.5 text-sm text-foreground hover:bg-dark-100',
                focusRingClassName
              )}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
