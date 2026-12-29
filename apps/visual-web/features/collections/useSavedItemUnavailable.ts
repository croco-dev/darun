'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { SavedItemAvailabilityOnCollectionsDocument } from '@darun/provider-graphql';
import type { SavedItem } from './collectionStore';

gql`
  query SavedItemAvailabilityOnCollections($id: String!, $isScreenshot: Boolean!, $isFlow: Boolean!, $isApp: Boolean!) {
    visualScreenshot(id: $id) @include(if: $isScreenshot) {
      id
    }
    visualFlow(id: $id) @include(if: $isFlow) {
      id
    }
    productBySlug(slug: $id) @include(if: $isApp) {
      id
    }
  }
`;

/** The ID or slug that the item's detail page looks up, or null for a stored address that cannot be read. */
function detailKey(href: string): string | null {
  try {
    const { pathname } = new URL(href, 'https://visual.invalid');
    return decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1)) || null;
  } catch {
    return null;
  }
}

/** True only when the public lookup answered that the item is gone. A failed lookup proves nothing. */
export function useSavedItemUnavailable({ kind, href }: SavedItem, enabled: boolean): boolean {
  const id = detailKey(href);
  const { data, error } = useQuery(
    SavedItemAvailabilityOnCollectionsDocument,
    enabled && id !== null
      ? {
          variables: { id, isScreenshot: kind === 'screenshot', isFlow: kind === 'flow', isApp: kind === 'app' },
          fetchPolicy: 'no-cache',
        }
      : skipToken
  );
  if (!data || error) return false;
  const found = { screenshot: data.visualScreenshot, flow: data.visualFlow, app: data.productBySlug }[kind];
  return found === null;
}
