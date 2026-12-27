'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useLazyQuery, useMutation, useQuery } from '@apollo/client/react';
import {
  EditProductOnEditAlternativeProductsDocument,
  SearchProductsOnEditAlternativeProductsDocument,
  TempProductBySlugOnEditAlternativeProductsDocument,
} from '@darun/provider-graphql';
import { useThrottledCallback } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

gql`
  query TempProductBySlugOnEditAlternativeProducts($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      manualAlternatives {
        id
        name
      }
    }
  }

  query SearchProductsOnEditAlternativeProducts($query: String!) {
    searchProducts(query: $query) {
      id
      name
    }
  }

  mutation EditProductOnEditAlternativeProducts($input: UpdateAlternativeProductInput!, $slug: String!) {
    updateAlternativeProduct(input: $input, slug: $slug) {
      product {
        id
        manualAlternatives {
          id
        }
      }
    }
  }
`;

export type UseEditAlternativeProductsProps = {
  slug: string;
  onSubmit?: () => void;
  onCancel?: () => void;
  onSavingChange?: (saving: boolean) => void;
};

export function useEditAlternativeProducts({
  slug,
  onSubmit,
  onCancel,
  onSavingChange,
}: UseEditAlternativeProductsProps) {
  const [searchedProducts, setSearchedProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; products: Array<{ id: string; name: string }> }>();
  const currentSearch = useRef<{ query: string } | null>(null);

  useLayoutEffect(() => {
    return () => {
      // Invalidate searches before Apollo and the throttle run their passive cleanup.
      currentSearch.current = null;
    };
  }, []);

  const {
    data,
    loading: isLoading,
    error,
    refetch,
  } = useQuery(TempProductBySlugOnEditAlternativeProductsDocument, {
    variables: { slug },
  });
  const product = data?.tempProductBySlug;
  const isReady = !isLoading && !error && Boolean(product?.id);
  const isNotFound = !isLoading && !error && !product;
  const [selection, setSelection] = useState<{
    slug: string;
    productId: string;
    ids: string[];
  } | null>(null);
  const currentAlternativeIds =
    selection?.slug === slug && selection.productId === product?.id
      ? selection.ids
      : (product?.manualAlternatives ?? []).map(item => item.id);
  const setAlternativeIds = (ids: string[]) => {
    if (!isReady || !product) return;
    setSelection({ slug, productId: product.id, ids });
  };
  const [searchProducts] = useLazyQuery(SearchProductsOnEditAlternativeProductsDocument);

  const [updateAlternativeProducts, { loading }] = useMutation(EditProductOnEditAlternativeProductsDocument, {
    refetchQueries: [TempProductBySlugOnEditAlternativeProductsDocument],
    onCompleted: ({ updateAlternativeProduct }) => {
      if (updateAlternativeProduct?.product?.id) {
        notifications.show({ message: '수정되었습니다!', color: 'teal' });
        const rawAlternatives = updateAlternativeProduct.product.manualAlternatives ?? [];
        const alternativeIds = rawAlternatives
          .map(item => item.id)
          .filter((id): id is string => typeof id === 'string');
        setSelection({
          slug,
          productId: updateAlternativeProduct.product.id,
          ids: alternativeIds,
        });

        onSubmit?.();
      }
    },
    onError: error => {
      const conflict = CombinedGraphQLErrors.is(error)
        ? error.errors.find(item => item.extensions?.code === 'alternative-product/conflict')
        : undefined;
      if (conflict) {
        notifications.show({ message: conflict.message, color: 'red' });
        return;
      }
      console.error('mutation failed:', error);
      notifications.show({ message: '수정에 실패했습니다.', color: 'red' });
    },
  });

  useEffect(() => {
    onSavingChange?.(loading);
  }, [loading, onSavingChange]);

  const submit = async () => {
    if (loading || !isReady) return;

    try {
      await updateAlternativeProducts({
        variables: {
          slug,
          input: {
            alternativeProductIds: currentAlternativeIds,
          },
        },
      });
    } catch (error) {
      console.error('mutation failed:', error);
    }
  };

  const search = useThrottledCallback(async (request: { query: string }) => {
    if (currentSearch.current !== request) return;
    try {
      const res = await searchProducts({ variables: { query: request.query } });
      if (currentSearch.current !== request) return;
      const foundProducts = res.data?.searchProducts;
      if (foundProducts) {
        setFound({ query: request.query, products: foundProducts });
        setSearchedProducts(prev => {
          const map = new Map<string, string>();
          for (const item of prev) {
            map.set(item.id, item.name);
          }
          for (const item of foundProducts) {
            if (item.id && item.name) {
              map.set(item.id, item.name);
            }
          }
          return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
        });
      }
    } catch (error) {
      if (currentSearch.current !== request) return;
      console.error('Search failed:', error);
      notifications.show({
        message: '검색 중 오류가 발생했습니다.',
        color: 'red',
      });
    }
  }, 300);

  const updateQuery = (query: string) => {
    const request = { query };
    currentSearch.current = request;
    setQuery(query);
    if (query.trim()) search(request);
  };

  const currentProductId = data?.tempProductBySlug?.id;
  const savedAlternatives = data?.tempProductBySlug?.manualAlternatives ?? [];
  const knownNames = new Map<string, string>();
  for (const item of [...savedAlternatives, ...searchedProducts]) {
    if (item.id && item.name) knownNames.set(item.id, item.name);
  }
  const toItem = (id: string) => ({ id, name: knownNames.get(id) ?? id });

  const selectedItems = currentAlternativeIds.map(toItem);
  const removedItems = savedAlternatives
    .filter(item => !currentAlternativeIds.includes(item.id))
    .map(item => toItem(item.id));
  const addedCount = currentAlternativeIds.filter(id => !savedAlternatives.some(item => item.id === id)).length;
  const searchItems = (found && found.query === query ? found.products : [])
    .filter(p => Boolean(p.id) && p.id !== currentProductId && !currentAlternativeIds.includes(p.id))
    .map(p => ({ id: p.id, name: p.name }));

  return {
    selectedItems,
    removedItems,
    addedCount,
    searchItems,
    addAlternative: (id: string) => {
      if (!currentAlternativeIds.includes(id)) setAlternativeIds([...currentAlternativeIds, id]);
    },
    removeAlternative: (id: string) => setAlternativeIds(currentAlternativeIds.filter(item => item !== id)),
    submit,
    onCancel,
    query,
    updateQuery,
    loading,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry: () => void refetch().catch(() => {}),
  };
}
