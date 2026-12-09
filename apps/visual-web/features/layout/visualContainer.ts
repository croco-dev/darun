import { cn } from '@darun/ui';

// Header, footer and every page share one content width so edges line up while navigating.
export function visualContainerClassName(className?: string) {
  return cn('mx-auto w-full max-w-[1440px] px-4 md:px-8', className);
}
