'use client';

import { SearchSuggestionList } from '@darun/ui';
import type { RefObject } from 'react';
import { VISUAL_CARD_IMAGE_LOADING } from '../perf/imageLoading';
import type { ProductSuggestion } from './useProductSearchSuggest';

const DEFAULT_ICON = '/images/default-product-icon.svg';

type ProductSearchSuggestProps = {
  inputId: string;
  inputRef: RefObject<HTMLInputElement | null>;
  inputValue: string;
  suggestions: readonly ProductSuggestion[];
  isSearching: boolean;
  onSelect: (product: ProductSuggestion) => void;
  onClose: () => void;
};

export function ProductSearchSuggest(props: ProductSearchSuggestProps) {
  return (
    <SearchSuggestionList
      {...props}
      label="서비스 검색 제안"
      searchingText="검색 중..."
      renderSuggestion={suggestion => (
        <>
          <img
            src={suggestion.logoUrl || DEFAULT_ICON}
            alt=""
            loading={VISUAL_CARD_IMAGE_LOADING}
            className="size-6 shrink-0 rounded-md object-contain"
            onError={event => {
              const img = event.currentTarget;
              if (!img.src.endsWith(DEFAULT_ICON)) {
                img.src = DEFAULT_ICON;
              }
            }}
          />
          <span className="truncate">{suggestion.name}</span>
        </>
      )}
    />
  );
}
