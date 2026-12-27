import { type VariantProps, cva } from 'class-variance-authority';
import { HTMLAttributes, ReactNode } from 'react';

import { cn } from '../lib/utils';

const sectionHeaderVariants = cva('flex flex-col', {
  variants: {
    size: {
      sm: 'gap-1.5',
      lg: 'gap-2.5',
    },
    align: {
      left: 'items-start text-left',
      center: 'items-center text-center',
    },
  },
  defaultVariants: {
    size: 'lg',
    align: 'left',
  },
});

export type SectionHeaderProps = HTMLAttributes<HTMLDivElement> & {
  title: string;
  subtitle?: string;
  moreLink?: ReactNode;
  size?: VariantProps<typeof sectionHeaderVariants>['size'];
  align?: VariantProps<typeof sectionHeaderVariants>['align'];
};

export function SectionHeader({
  title,
  subtitle,
  moreLink,
  size,
  align = 'left',
  className,
  ...props
}: SectionHeaderProps) {
  const isCentered = align === 'center';
  const isSmall = size === 'sm';
  return (
    <div className={cn(sectionHeaderVariants({ size, align }), className)} {...props}>
      <div
        className={cn(
          'flex w-full gap-4',
          isCentered
            ? 'relative items-center justify-center text-center'
            : 'flex-wrap items-center justify-between gap-y-1'
        )}
      >
        <h2
          className={cn(
            'break-words [word-break:keep-all] font-bold leading-tight tracking-tight text-foreground',
            isSmall ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
          )}
        >
          {title}
        </h2>
        {moreLink && (
          <span className={cn('inline-flex shrink-0 items-center', isCentered && 'absolute right-0')}>{moreLink}</span>
        )}
      </div>
      {subtitle && (
        <p
          className={cn(
            'max-w-2xl break-words [word-break:keep-all] text-sm leading-relaxed text-muted-foreground',
            isCentered && 'mx-auto'
          )}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
