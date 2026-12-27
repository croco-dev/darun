import { type VariantProps, cva } from 'class-variance-authority';
import { ButtonHTMLAttributes, ElementType, ReactNode, Ref } from 'react';

import { cn, focusRingClassName } from '../lib/utils';

const buttonVariants = cva(
  `inline-flex h-fit w-fit items-center justify-center rounded-xl border text-sm font-semibold tracking-tight transition-colors duration-150 ${focusRingClassName} disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none no-underline hover:no-underline select-none`,
  {
    variants: {
      variant: {
        base: '',
        contained: '',
        text: 'border-transparent bg-transparent shadow-none',
        shadow: '',
      },
      size: {
        sm: 'px-3 py-2',
        md: 'px-3.5 py-2 sm:px-4 sm:py-2.5',
        lg: 'px-4 py-2.5 sm:px-5 sm:py-3',
      },
      color: {
        primary: '',
        secondary: '',
        danger: '',
      },
      active: {
        true: '',
        false: '',
      },
    },
    compoundVariants: [
      {
        variant: 'base',
        color: 'primary',
        className:
          'border-dark-900 bg-dark-900 text-white visited:text-white hover:bg-dark-800 hover:border-dark-800 active:bg-dark-900',
      },
      {
        variant: 'base',
        color: 'secondary',
        className:
          'border-transparent bg-transparent text-dark-900 visited:text-dark-900 hover:bg-dark-100 active:bg-dark-150',
      },
      {
        variant: 'contained',
        color: 'primary',
        className:
          'border-dark-900 bg-dark-900 text-white visited:text-white hover:bg-dark-800 hover:border-dark-800 active:bg-dark-900',
      },
      {
        variant: 'contained',
        color: 'secondary',
        className:
          'border-dark-200 bg-background text-dark-900 visited:text-dark-900 hover:bg-dark-100 hover:border-dark-300 active:bg-dark-150',
      },
      {
        variant: 'base',
        color: 'danger',
        className:
          'border-destructive bg-destructive text-destructive-foreground visited:text-destructive-foreground hover:bg-cherry-800 hover:border-cherry-800 active:bg-cherry-900',
      },
      {
        variant: 'contained',
        color: 'danger',
        className:
          'border-destructive bg-destructive text-destructive-foreground visited:text-destructive-foreground hover:bg-cherry-800 hover:border-cherry-800 active:bg-cherry-900',
      },
      {
        variant: 'text',
        color: 'primary',
        className: 'text-dark-900 visited:text-dark-900 hover:bg-dark-100 active:bg-dark-150',
      },
      {
        variant: 'text',
        color: 'secondary',
        className: 'text-dark-900 visited:text-dark-900 hover:bg-dark-100 active:bg-dark-150',
      },
      {
        variant: 'text',
        color: 'danger',
        className: 'text-destructive visited:text-destructive hover:bg-destructive-subtle active:bg-destructive-border',
      },
      {
        variant: 'text',
        active: true,
        className: 'bg-dark-100 hover:bg-dark-150 active:bg-dark-200',
      },
      {
        variant: 'shadow',
        color: 'primary',
        className:
          'border-dark-900 bg-dark-900 text-white visited:text-white hover:bg-dark-800 hover:border-dark-800 active:bg-dark-950',
      },
      {
        variant: 'shadow',
        color: 'secondary',
        className:
          'border-border-strong bg-background text-foreground visited:text-foreground hover:bg-muted active:bg-dark-100',
      },
    ],
    defaultVariants: {
      variant: 'base',
      size: 'md',
      color: 'primary',
      active: false,
    },
  }
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;
type ButtonColor = NonNullable<VariantProps<typeof buttonVariants>['color']>;

export type ButtonKind = 'text' | 'textActive' | 'primary';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  as?: ElementType;
  ref?: Ref<HTMLButtonElement>;
  children?: ReactNode;
  href?: string;
  target?: string;
  rel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  color?: ButtonColor;
  active?: boolean;
  isActive?: boolean;
  kind?: ButtonKind;
};

// Touch screens get a 40px floor; a fine pointer keeps the compact size.
const touchHeightClassName = 'min-h-10 pointer-fine:min-h-0';
// A caller that sizes the button itself (min-h-11, h-10, size-8) keeps that size on every pointer.
const ownHeightPattern = /(?:^|\s)(?:min-h|h|size)-/;

const buttonColorByVariant: Record<ButtonVariant, ButtonColor> = {
  base: 'primary',
  contained: 'primary',
  text: 'secondary',
  shadow: 'secondary',
};

function resolveButtonVariant(variant?: ButtonVariant, kind?: ButtonKind): ButtonVariant {
  if (variant) {
    return variant;
  }

  if (kind === 'text' || kind === 'textActive') {
    return 'text';
  }

  return 'base';
}

function resolveButtonColor(variant: ButtonVariant, color?: ButtonColor, kind?: ButtonKind): ButtonColor {
  if (color) {
    return color;
  }

  if (kind === 'primary') {
    return 'primary';
  }

  if (kind === 'text' || kind === 'textActive') {
    return 'secondary';
  }

  return buttonColorByVariant[variant];
}

function resolveButtonActive(active?: boolean, isActive?: boolean, kind?: ButtonKind): boolean {
  if (typeof active === 'boolean') {
    return active;
  }

  if (typeof isActive === 'boolean') {
    return isActive;
  }

  return kind === 'textActive';
}

export function Button({
  as,
  children,
  className,
  variant,
  size,
  color,
  active,
  isActive,
  kind,
  type,
  disabled,
  href,
  target,
  rel,
  ...props
}: ButtonProps) {
  const isDisabledLink = disabled && href !== undefined && as !== 'button';
  const Component = isDisabledLink ? 'button' : (as ?? 'button');
  const resolvedVariant = resolveButtonVariant(variant, kind);
  const resolvedColor = resolveButtonColor(resolvedVariant, color, kind);
  const resolvedActive = resolveButtonActive(active, isActive, kind);
  const resolvedType = Component === 'button' ? (type ?? 'button') : type;

  return (
    <Component
      type={resolvedType}
      disabled={disabled}
      href={isDisabledLink ? undefined : href}
      target={isDisabledLink ? undefined : target}
      rel={isDisabledLink ? undefined : rel}
      className={cn(
        buttonVariants({
          variant: resolvedVariant,
          size,
          color: resolvedColor,
          active: resolvedActive,
        }),
        !ownHeightPattern.test(className ?? '') && touchHeightClassName,
        className
      )}
      {...props}
    >
      {children}
    </Component>
  );
}

export { buttonVariants };
export type { ButtonColor, ButtonSize, ButtonVariant };
