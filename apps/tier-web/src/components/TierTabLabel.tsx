'use client';

import { cn } from '@darun/ui';
import { useLinkStatus } from 'next/link';

/** Moves the underline to the pressed tab while the server renders the next tier list. */
export function TierTabLabel({ label, count, isActive }: { label: string; count?: number; isActive: boolean }) {
  const { pending } = useLinkStatus();

  return (
    <>
      <span className={cn(pending && 'text-foreground')}>
        {label}
        {count !== undefined && (
          <>
            {' '}
            <span className="font-normal tabular-nums text-muted-foreground">{count}</span>
          </>
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-x-3 bottom-0 h-0.5 rounded-full transition-transform motion-reduce:transition-none',
          isActive ? 'scale-x-100 bg-foreground' : 'scale-x-0 bg-foreground',
          pending && 'scale-x-100 animate-pulse bg-muted-foreground motion-reduce:animate-none'
        )}
      />
    </>
  );
}
