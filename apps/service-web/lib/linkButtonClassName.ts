import { buttonVariants, cn } from '@darun/ui';

// Links that keep Next prefetch off cannot pass `prefetch` through Button's props, so they take Button's look directly.
export function linkButtonClassName(color: 'primary' | 'secondary' = 'secondary') {
  return cn(buttonVariants({ variant: 'shadow', color }), 'min-h-10 pointer-fine:min-h-0');
}
