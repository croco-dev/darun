import { AnalyticsEvents, track } from '@darun/analytics-client';
import type { IntentSuggestion } from './findSearchSuggestions';

export function trackIntentSelection(suggestion: IntentSuggestion) {
  if (suggestion.kind !== 'compare') return;
  track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
    productSlug: suggestion.first.slug,
    action: 'navigate',
    source: 'search',
    compareCount: 2,
    targetSlug: suggestion.second.slug,
  });
}
