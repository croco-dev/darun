'use client';

import { ArrowRight, Layers, LogoImage } from '@darun/ui';
import { useTranslations } from 'next-intl';
import type { SearchSuggestion } from './findSearchSuggestions';

export function SuggestionRow({ suggestion }: { suggestion: SearchSuggestion }) {
  const t = useTranslations('Search.suggestions');
  switch (suggestion.kind) {
    case 'product':
      return (
        <>
          <SuggestionLogo product={suggestion.product} />
          <span className="truncate font-medium">{suggestion.product.name}</span>
        </>
      );
    case 'category':
      return (
        <>
          <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
            <Layers size={18} aria-hidden="true" />
          </span>
          <span className="truncate font-medium">{suggestion.label}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t('category')}</span>
        </>
      );
    case 'alternatives':
      return (
        <>
          <SuggestionLogo product={suggestion.product} />
          <span className="truncate font-medium">{t('alternatives', { name: suggestion.product.name })}</span>
          <ArrowRight size={16} aria-hidden="true" className="ml-auto shrink-0 text-muted-foreground" />
        </>
      );
    case 'compare':
      return (
        <>
          <SuggestionLogo product={suggestion.first} />
          <SuggestionLogo product={suggestion.second} />
          <span className="truncate font-medium">
            {t('compare', { first: suggestion.first.name, second: suggestion.second.name })}
          </span>
          <ArrowRight size={16} aria-hidden="true" className="ml-auto shrink-0 text-muted-foreground" />
        </>
      );
  }
}

function SuggestionLogo({ product }: { product: { name: string; logoUrl?: string | null } }) {
  return (
    <LogoImage
      src={product.logoUrl ?? undefined}
      fallbackSrc="/images/default-product-icon.svg"
      fallbackLabel={product.name}
      alt=""
      aria-hidden="true"
      width={24}
      height={24}
      className="size-6 shrink-0 rounded-md border border-border bg-background object-contain"
    />
  );
}
