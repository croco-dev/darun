import { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

import { cn, focusRingClassName } from '../lib/utils';

const chipVariants = {
  square: 'rounded-md px-2 py-0.5 text-xs font-semibold tracking-tight',
  circle: 'rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-tight',
} as const;

const chipColors = {
  filledGray: 'border-dark-150/70 bg-surface-100 text-dark-700 shadow-2xs',
  filledDark: 'border-transparent bg-dark-900 text-dark-100',
  outlineGray: 'border-dark-150 bg-surface-100 text-dark-700',
  success: 'border-success-border bg-success-subtle text-success',
  warning: 'border-warning-border bg-warning-subtle text-warning',
  danger: 'border-destructive-border bg-destructive-subtle text-destructive',
  info: 'border-info-border bg-info-subtle text-info',
} as const;

const chipHoverColors: Partial<Record<ChipColor, string>> = {
  filledGray: 'hover:border-dark-300 hover:bg-surface-200 hover:text-dark-900',
  filledDark: 'hover:bg-dark-800',
  outlineGray: 'hover:border-dark-300 hover:bg-surface-200 hover:text-dark-900',
};

type ChipVariant = keyof typeof chipVariants;
type ChipColor = keyof typeof chipColors;

type ChipCommonProps = {
  children: ReactNode;
  className?: string;
  variant?: ChipVariant;
  color?: ChipColor;
};

type DivChipProps = ChipCommonProps & HTMLAttributes<HTMLDivElement> & { as?: 'div' };
type AnchorChipProps = ChipCommonProps & AnchorHTMLAttributes<HTMLAnchorElement> & { as: 'a' };
type ButtonChipProps = ChipCommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { as: 'button' };

export type ChipProps = DivChipProps | AnchorChipProps | ButtonChipProps;

export function Chip({
  as = 'div',
  children,
  className,
  color = 'filledGray',
  variant = 'square',
  ...props
}: ChipProps) {
  const chipClassName = cn(
    'inline-flex shrink-0 select-none items-center truncate max-w-[200px] sm:max-w-xs border leading-none transition-all duration-200 ease-out motion-reduce:transition-none',
    focusRingClassName,
    chipVariants[variant],
    chipColors[color],
    as !== 'div' && chipHoverColors[color],
    as !== 'div' && 'min-h-[28px] sm:min-h-0 active:scale-[0.97] motion-reduce:transform-none',
    as === 'button' && 'cursor-pointer disabled:pointer-events-none disabled:opacity-50',
    className
  );

  const defaultTitle = typeof children === 'string' ? children : undefined;

  if (as === 'a') {
    const anchorProps = props as AnchorHTMLAttributes<HTMLAnchorElement>;

    return (
      <a title={anchorProps.title ?? defaultTitle} className={chipClassName} {...anchorProps}>
        {children}
      </a>
    );
  }

  if (as === 'button') {
    const buttonProps = props as ButtonHTMLAttributes<HTMLButtonElement>;

    return (
      <button
        type={buttonProps.type ?? 'button'}
        title={buttonProps.title ?? defaultTitle}
        className={chipClassName}
        {...buttonProps}
      >
        {children}
      </button>
    );
  }

  const divProps = props as HTMLAttributes<HTMLDivElement>;

  return (
    <div title={divProps.title ?? defaultTitle} className={chipClassName} {...divProps}>
      {children}
    </div>
  );
}

export type { ChipColor, ChipVariant };
