import { cva, VariantProps } from 'class-variance-authority';
import { HTMLAttributes, ReactNode } from 'react';

import { cn } from '../lib/utils';

const pageHeadingVariants = cva('flex flex-col', {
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

export type PageHeadingProps = HTMLAttributes<HTMLDivElement> & {
  title: string;
  subtitle?: string;
  moreLink?: ReactNode;
  size?: VariantProps<typeof pageHeadingVariants>['size'];
  align?: VariantProps<typeof pageHeadingVariants>['align'];
  /** `inverse` sets light text for a heading placed on a dark image or surface. */
  tone?: 'default' | 'inverse';
};

export function PageHeading({
  title,
  subtitle,
  moreLink,
  size,
  align = 'left',
  tone = 'default',
  className,
  ...props
}: PageHeadingProps) {
  const inverse = tone === 'inverse';
  const isCentered = align === 'center';
  const isSmall = size === 'sm';
  return (
    <div className={cn(pageHeadingVariants({ size, align }), className)} {...props}>
      <div
        className={cn(
          'flex w-full gap-4',
          isCentered
            ? 'relative items-center justify-center text-center'
            : 'flex-wrap items-center justify-between gap-y-3'
        )}
      >
        <h1
          className={cn(
            'min-w-0 break-words [word-break:keep-all] font-bold leading-tight tracking-tight',
            inverse ? 'text-white' : 'text-foreground',
            isSmall ? 'text-2xl sm:text-3xl' : 'text-2xl sm:text-3xl md:text-4xl'
          )}
        >
          {title}
        </h1>
        {moreLink && (
          <span className={cn('inline-flex shrink-0 items-center', isCentered && 'absolute right-0')}>{moreLink}</span>
        )}
      </div>
      {subtitle && (
        <p
          className={cn(
            'max-w-2xl break-words [word-break:keep-all] text-base leading-relaxed',
            inverse ? 'text-white/85' : 'text-muted-foreground',
            isCentered && 'mx-auto'
          )}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
