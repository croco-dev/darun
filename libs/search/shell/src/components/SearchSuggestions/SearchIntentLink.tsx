'use client';

import { cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { IntentSuggestion } from './findSearchSuggestions';
import { SuggestionRow } from './SuggestionRow';
import { trackIntentSelection } from './trackIntentSelection';

/** Leads a submitted "A vs B" or "alternatives to A" to the page that answers it. */
export function SearchIntentLink({ suggestion }: { suggestion: IntentSuggestion }) {
  return (
    <Link
      href={suggestion.href}
      onClick={() => trackIntentSelection(suggestion)}
      onAuxClick={event => {
        if (event.button === 1) trackIntentSelection(suggestion);
      }}
      className={cn(
        focusRingClassName,
        'flex min-h-14 w-full max-w-2xl items-center gap-2.5 rounded-card border border-border-strong bg-background px-4 py-3 text-base text-foreground transition-colors duration-150 hover:border-foreground hover:bg-muted/40 motion-reduce:transition-none'
      )}
    >
      <SuggestionRow suggestion={suggestion} />
    </Link>
  );
}
