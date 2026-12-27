'use client';

import { ChevronDown, cn, focusRingClassName } from '@darun/ui';
import { useId, useState, type ReactNode } from 'react';

type CompareRowProps = {
  field: string;
  label: string;
  description?: string;
  columnIds: readonly [string, string];
  values: readonly [ReactNode, ReactNode];
  /**
   * `clamp` shortens long text in both cells until the row is opened; `hidden` keeps the cells closed until then.
   * Rows without it always show their values.
   */
  fold?: { mode: 'clamp' | 'hidden'; openLabel: string; closeLabel: string };
  /** Says that nothing is registered for that service, which is not the same as the service lacking it. */
  emptyLabel?: string;
  /** One value both services share, shown once across both columns instead of twice. */
  shared?: ReactNode;
};

// Every row keeps the two services side by side at every width; the column position tells them apart.
export function CompareRow({
  field,
  label,
  description,
  columnIds,
  values,
  emptyLabel = '—',
  fold,
  shared,
}: CompareRowProps) {
  const [open, setOpen] = useState(false);
  const cellsId = useId();
  const rowHeaderId = `compare-field-${field}`;
  const hidden = fold?.mode === 'hidden' && !open;

  return (
    <tr role="row" className="grid grid-cols-2 gap-y-2 border-b border-border p-4 last:border-b-0 md:p-5">
      <th
        id={rowHeaderId}
        tabIndex={field.startsWith('feature-') ? -1 : undefined}
        role="rowheader"
        scope="row"
        aria-labelledby={`${rowHeaderId}-label`}
        className="col-span-2 flex scroll-mt-36 flex-wrap items-baseline justify-between gap-x-3 text-left text-sm font-bold tracking-tight break-words break-keep text-foreground md:text-base md:scroll-mt-52"
      >
        <span id={`${rowHeaderId}-label`} className="min-w-0">
          {label}
          {description && (
            <span className="mt-1 block text-xs font-normal text-muted-foreground wrap-anywhere md:text-sm">
              {description}
            </span>
          )}
        </span>
        {fold && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${cellsId}-0 ${cellsId}-1`}
            aria-describedby={`${rowHeaderId}-label`}
            onClick={() => setOpen(current => !current)}
            className={cn(
              focusRingClassName,
              '-my-2 inline-flex min-h-10 items-center gap-1 rounded-md px-1 font-semibold text-foreground pointer-fine:min-h-0 pointer-fine:py-1'
            )}
          >
            {open ? fold.closeLabel : fold.openLabel}
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={cn('shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')}
            />
          </button>
        )}
      </th>
      {shared !== undefined ? (
        <td role="cell" headers={`${rowHeaderId} ${columnIds.join(' ')}`} className="col-span-2 min-w-0">
          <div
            className="text-sm leading-relaxed text-foreground wrap-anywhere break-keep"
            data-testid={`compare-row-${field}`}
          >
            {shared}
          </div>
        </td>
      ) : (
        columnIds.map((columnId, index) => (
          <td
            key={columnId}
            id={`${cellsId}-${index}`}
            role="cell"
            headers={`${rowHeaderId} ${columnId}`}
            hidden={hidden}
            className="min-w-0 first-of-type:border-r first-of-type:border-border first-of-type:pr-3 last:pl-3 md:first-of-type:pr-5 md:last:pl-5"
          >
            <div
              className={cn(
                'text-sm leading-relaxed text-foreground wrap-anywhere break-keep',
                fold?.mode === 'clamp' && !open && 'line-clamp-3'
              )}
              data-testid={`compare-row-${field}-${index + 1}`}
            >
              {values[index] || <span className="text-muted-foreground">{emptyLabel}</span>}
            </div>
          </td>
        ))
      )}
    </tr>
  );
}
