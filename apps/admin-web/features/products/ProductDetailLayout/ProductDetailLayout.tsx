'use client';

import { cn, focusRingClassName } from '@darun/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Sections share one card per column, so each section draws only a heading row instead of its own panel. */
export const detailSectionHeaderClassName = 'border-b-0 pt-4 pb-0';

/** Rail actions stay quieter than the values they edit. */
export const railActionClassName = 'px-2 py-1 font-medium text-muted-foreground hover:text-foreground';

export function DetailRailSection({
  title,
  action,
  id,
  children,
}: {
  title: string;
  action?: ReactNode;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className="scroll-mt-16 px-4 py-3.5 focus:outline-none xl:scroll-mt-5"
    >
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const collapsedHeight = 224;

/** Long content shows its first lines so the sections after it stay within reach. */
export function CollapsibleBlock({ children, label }: { children: ReactNode; label: string }) {
  const content = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const element = content.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setOverflowing(element.offsetHeight > collapsedHeight + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const clipped = !expanded && overflowing;

  return (
    <div>
      <div
        style={expanded ? undefined : { maxHeight: collapsedHeight }}
        className={cn(
          !expanded && 'overflow-hidden',
          clipped && '[mask-image:linear-gradient(to_bottom,black_70%,transparent)]'
        )}
      >
        <div ref={content}>{children}</div>
      </div>
      {overflowing && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`${label} ${expanded ? '접기' : '전체 보기'}`}
          className={cn('mt-1 text-sm font-medium text-foreground underline underline-offset-4', focusRingClassName)}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? '접기' : '전체 보기'}
        </button>
      )}
    </div>
  );
}
