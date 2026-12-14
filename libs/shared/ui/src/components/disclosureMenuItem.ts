import { cn, focusRingClassName } from '../lib/utils';

// Kept out of the client module so server components can read the class names as plain strings.
// Rows inside the menu share one shape so links and buttons line up.
export const disclosureMenuItemClassName = cn(
  focusRingClassName,
  'flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-foreground hover:bg-muted pointer-fine:min-h-10'
);
