'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { getProductPreviousNamesError, normalizeProductPreviousNames } from '@darun/products-domain/info';
import {
  EditProductOnProductPreviousNamesFormDocument,
  TempProductBySlugOnProductPreviousNamesFormDocument,
} from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';

gql`
  query TempProductBySlugOnProductPreviousNamesForm($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      name
      previousNames
    }
  }

  mutation EditProductOnProductPreviousNamesForm($slug: String!, $input: EditProductInput!) {
    editProduct(slug: $slug, input: $input) {
      product {
        id
        previousNames
      }
    }
  }
`;

type ProductPreviousNamesFormProps = {
  slug: string;
};

export function useProductPreviousNamesForm({ slug }: ProductPreviousNamesFormProps) {
  const [draft, setDraft] = useState<{ slug: string; value: string[] } | null>(null);
  const setPreviousNames = (value: string[]) => setDraft({ slug, value });

  const {
    data,
    loading: isLoading,
    error,
    refetch,
  } = useQuery(TempProductBySlugOnProductPreviousNamesFormDocument, {
    variables: { slug },
  });
  const isReady = !isLoading && !error && Boolean(data?.tempProductBySlug?.id);
  const isNotFound = !isLoading && !error && !data?.tempProductBySlug;

  const productName = data?.tempProductBySlug?.name.trim() ?? '';
  const fetchedPreviousNames = data?.tempProductBySlug?.previousNames ?? [];
  const previousNames = draft?.slug === slug ? draft.value : fetchedPreviousNames;

  const [editProduct, { loading: isSaving }] = useMutation(EditProductOnProductPreviousNamesFormDocument, {
    refetchQueries: [TempProductBySlugOnProductPreviousNamesFormDocument],
    awaitRefetchQueries: true,
    onError: error => {
      notifications.show({ message: error.message, color: 'red' });
    },
    onCompleted: data => {
      if (data?.editProduct?.product?.id) {
        notifications.show({
          message: '이전 이름을 저장했어요. 검색 반영에는 잠시 걸릴 수 있어요.',
          color: 'teal',
        });
        setPreviousNames(data.editProduct.product.previousNames ?? []);
      }
    },
  });

  const changePreviousName = (index: number, value: string) => {
    if (isSaving || !isReady) return;
    setPreviousNames(previousNames.map((name, nameIndex) => (nameIndex === index ? value : name)));
  };

  const addPreviousName = () => {
    if (isSaving || !isReady) return;
    setPreviousNames([...previousNames, '']);
  };

  const removePreviousName = (index: number) => {
    if (isSaving || !isReady) return;
    setPreviousNames(previousNames.filter((_, nameIndex) => nameIndex !== index));
  };

  const applyPreviousNames = async () => {
    if (isSaving || !isReady) return;
    const normalized = normalizeProductPreviousNames(previousNames);
    const validationError = getProductPreviousNamesError(normalized, productName);
    if (validationError) {
      notifications.show({ message: validationError, color: 'red' });
      return;
    }
    const unchanged =
      normalized.length === fetchedPreviousNames.length &&
      normalized.every((name, index) => name === fetchedPreviousNames[index]);
    if (unchanged) return;
    try {
      await editProduct({ variables: { slug, input: { previousNames: normalized } } });
    } catch (error) {
      console.error('mutation failed:', error);
    }
  };

  return {
    previousNames,
    changePreviousName,
    addPreviousName,
    removePreviousName,
    applyPreviousNames,
    isSaving,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry: () => void refetch().catch(() => {}),
  };
}
