import { ChevronRight, cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale } from 'next-intl';

export function CategoriesMoreLink({ label }: { label: string }) {
  return (
    <Link
      href={`/${useLocale()}/categories`}
      className={cn(
        focusRingClassName,
        'inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground motion-reduce:transition-none pointer-fine:min-h-0'
      )}
    >
      {label}
      <ChevronRight size={14} aria-hidden="true" className="shrink-0" />
    </Link>
  );
}
