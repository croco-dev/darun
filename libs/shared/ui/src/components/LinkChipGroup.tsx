import { Link } from '@darun/utils-router';
import { cn, focusRingClassName } from '../lib/utils';
import { Check } from './icons';

export type LinkChip = {
  key: string;
  href: string;
  label: string;
  current: boolean;
};

type LinkChipGroupProps = {
  label: string;
  items: readonly LinkChip[];
  /** `chips` wrap freely for open-ended choices; `segmented` joins a few views of the same list. */
  variant?: 'chips' | 'segmented';
  className?: string;
};

// Each choice is a link, so the selection lives in the address and survives reloads and sharing.
export function LinkChipGroup({ label, items, variant = 'chips', className }: LinkChipGroupProps) {
  const segmented = variant === 'segmented';
  return (
    <nav aria-label={label} className={className}>
      <ul
        className={cn(
          'flex gap-2',
          segmented ? 'w-fit max-w-full gap-1 rounded-full border border-border bg-muted p-1' : 'flex-wrap'
        )}
      >
        {items.map(item => (
          <li key={item.key} className="min-w-0">
            <Link
              href={item.href}
              scroll={false}
              aria-current={item.current ? 'page' : undefined}
              className={cn(
                focusRingClassName,
                'inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors duration-150 motion-reduce:transition-none',
                item.current
                  ? 'border-foreground bg-background font-semibold text-foreground'
                  : cn(
                      'text-muted-foreground hover:text-foreground',
                      segmented ? 'border-transparent' : 'border-border bg-background hover:border-border-strong'
                    )
              )}
            >
              {item.current && !segmented && <Check size={14} aria-hidden="true" className="shrink-0" />}
              <span className="truncate">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
