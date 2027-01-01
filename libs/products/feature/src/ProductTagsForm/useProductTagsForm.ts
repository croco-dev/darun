'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { getProductTagNameLengthError } from '@darun/products-domain/info';
import {
  TempProductBySlugOnProductTagsFormDocument,
  UpdateProductTagsOnProductTagFormDocument,
} from '@darun/provider-graphql';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';

gql`
  query TempProductBySlugOnProductTagsForm($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      tags {
        id
        name
      }
    }
  }

  mutation UpdateProductTagsOnProductTagForm($slug: String!, $input: UpdateProductTagsInput!) {
    updateProductTags(slug: $slug, input: $input) {
      product {
        id
        tags {
          id
          name
        }
      }
    }
  }
`;

type ProductTagsFormProps = {
  slug: string;
};

export function useProductTagsForm({ slug }: ProductTagsFormProps) {
  const [draft, setDraft] = useState<{ slug: string; value: string[] } | null>(null);
  const setTags = (value: string[]) => setDraft({ slug, value });

  const {
    data,
    loading: isLoading,
    error,
    refetch,
  } = useQuery(TempProductBySlugOnProductTagsFormDocument, {
    variables: { slug },
  });
  const isReady = !isLoading && !error && Boolean(data?.tempProductBySlug?.id);
  const isNotFound = !isLoading && !error && !data?.tempProductBySlug;

  const fetchedTags = data?.tempProductBySlug?.tags?.map(tag => tag.name) ?? [];
  const currentTags = draft?.slug === slug ? draft.value : fetchedTags;

  // Surrounding spaces are removed on save, so they do not count toward the limit.
  const tagErrors = currentTags.map(tag => getProductTagNameLengthError(tag.trim()));

  const [updateProductTags, { loading: isSaving }] = useMutation(UpdateProductTagsOnProductTagFormDocument, {
    refetchQueries: [TempProductBySlugOnProductTagsFormDocument],
    onError: error => {
      notifications.show({ message: error.message, color: 'red' });
    },
    onCompleted: data => {
      if (data?.updateProductTags?.product?.id) {
        notifications.show({
          message: '태그 수정이 반영되었어요.',
          color: 'teal',
        });
        const updated = data.updateProductTags.product.tags?.map(t => t.name) ?? [];
        setTags(updated);
      }
    },
  });

  const changeTag = (index: number, value: string) => {
    if (isSaving || !isReady) return;
    setTags(currentTags.map((tag, tagIndex) => (tagIndex === index ? value : tag)));
  };

  const addTag = () => {
    if (isSaving || !isReady) return;
    setTags([...currentTags, '']);
  };

  const removeTag = (index: number) => {
    if (isSaving || !isReady) return;
    setTags(currentTags.filter((_, tagIndex) => tagIndex !== index));
  };

  const applyTags = async () => {
    if (isSaving || !isReady || tagErrors.some(Boolean)) return;
    try {
      const tagNames = [...new Set(currentTags.filter(tag => tag.trim()))];
      const trimUnmatchedNames = tagNames.some(tag => tag !== tag.trim());
      await updateProductTags({
        variables: {
          slug,
          input: {
            tagNames,
            ...(trimUnmatchedNames && { trimUnmatchedNames }),
          },
        },
      });
    } catch (error) {
      console.error('mutation failed:', error);
    }
  };

  return {
    tags: currentTags,
    tagErrors,
    changeTag,
    addTag,
    removeTag,
    applyTags,
    isSaving,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry: () => void refetch().catch(() => {}),
  };
}
