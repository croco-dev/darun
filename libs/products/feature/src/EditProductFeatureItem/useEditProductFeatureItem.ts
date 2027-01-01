'use client';

import { gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { useMutation, useQuery } from '@apollo/client/react';
import { isProductFeatureTextTooLong, PRODUCT_FEATURE_TEXT_LIMITS } from '@darun/products-domain/feature-text';
import {
  FeatureOnEditProductFeatureItemDocument,
  TempProductBySlugOnProductFeatureTableDocument,
  UpdateProductFeatureOnEditProductFeatureItemDocument,
} from '@darun/provider-graphql';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';

gql`
  query FeatureOnEditProductFeatureItem($id: ID!) {
    feature(id: $id) {
      id
      emoji
      name
      summary
      revision
    }
  }

  mutation UpdateProductFeatureOnEditProductFeatureItem($input: UpdateProductFeatureInput!, $featureId: String!) {
    updateProductFeature(input: $input, id: $featureId) {
      feature {
        id
      }
    }
  }
`;

export type EditProductFeatureItemProps = {
  featureId: string;
  productId: string;
  onSaved?: (featureId: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  unsavedRef?: Ref<() => boolean>;
};

type FormValues = {
  emoji?: string;
  name?: string;
  summary?: string;
};

export function useEditProductFeatureItem({
  featureId,
  productId,
  onSaved,
  onSubmit,
  onCancel,
  unsavedRef,
}: EditProductFeatureItemProps) {
  const apolloClient = useApolloClient();
  const isMounted = useRef(false);
  const editedRevision = useRef<number | undefined>(undefined);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const {
    data,
    error: queryError,
    loading: queryLoading,
  } = useQuery(FeatureOnEditProductFeatureItemDocument, {
    variables: { id: featureId },
    fetchPolicy: 'network-only',
  });
  const [updateFeature, { loading: mutationLoading }] = useMutation(
    UpdateProductFeatureOnEditProductFeatureItemDocument,
    {
      refetchQueries: ({ data }) => {
        const savedId = data?.updateProductFeature?.feature.id;
        if (savedId) onSaved?.(savedId);
        return [TempProductBySlugOnProductFeatureTableDocument];
      },
      onQueryUpdated: query => {
        if (apolloClient.getObservableQueries([TempProductBySlugOnProductFeatureTableDocument]).has(query)) {
          // The table reports lookup errors and retries only the read after a successful save.
          return query
            .refetch()
            .retain()
            .catch(() => undefined);
        }
      },
      onCompleted: () => {
        apolloClient.cache.evict({ fieldName: 'feature', args: { id: featureId } });
        if (!isMounted.current) return;
        notifications.show({ message: '수정되었습니다.', color: 'teal' });
        onSubmit?.();
      },
      onError: error => {
        if (isMounted.current) {
          notifications.show({ message: error.message, color: 'red' });
          return;
        }
        // While another editor is open, the failure would read as that editor's own.
        const isAnotherEditorOpen = typeof unsavedRef === 'object' && Boolean(unsavedRef?.current);
        if (isAnotherEditorOpen) return;
        notifications.show({
          title: '기능 정보를 저장하지 못했습니다.',
          message: error.message,
          color: 'red',
        });
      },
    }
  );

  const form = useForm<FormValues>({
    mode: 'uncontrolled',
    initialValues: {
      emoji: '',
      name: '',
      summary: '',
    },
    validate: {
      emoji: value => {
        const emoji = value?.trim();
        if (!emoji) return '이모지를 입력해주세요.';
        return isProductFeatureTextTooLong('emoji', emoji)
          ? `이모지는 ${PRODUCT_FEATURE_TEXT_LIMITS.emoji}자 이내로 입력해 주세요.`
          : null;
      },
      name: value => {
        const name = value?.trim();
        if (!name) return '기능 이름을 입력해주세요.';
        return isProductFeatureTextTooLong('name', name)
          ? `기능 이름은 ${PRODUCT_FEATURE_TEXT_LIMITS.name}자 이내로 입력해 주세요.`
          : null;
      },
      summary: value =>
        isProductFeatureTextTooLong('summary', value?.trim())
          ? `요약은 ${PRODUCT_FEATURE_TEXT_LIMITS.summary}자 이내로 입력해 주세요.`
          : null,
    },
  });

  useEffect(() => {
    if (data?.feature?.id !== featureId || editedRevision.current !== undefined) return;
    editedRevision.current = data.feature.revision;
    const values = {
      emoji: data.feature.emoji ?? '',
      name: data.feature.name ?? '',
      summary: data.feature.summary ?? '',
    };
    form.setInitialValues(values);
    form.setValues(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.feature?.id]);

  // A request already sent keeps saving after the dialog closes, so closing does not ask.
  // onError reports a later failure unless another editor is open by then.
  useImperativeHandle(unsavedRef, () => () => !mutationLoading && form.isDirty());

  const submit = async (values: FormValues) => {
    if (mutationLoading) return;
    if (queryError || data?.feature?.id !== featureId || editedRevision.current === undefined) return;
    if (!values.emoji?.trim() || !values.name?.trim()) {
      notifications.show({ message: '기능 정보를 모두 입력해주세요.', color: 'red' });
      return;
    }

    try {
      await updateFeature({
        variables: {
          featureId,
          input: {
            emoji: values.emoji.trim(),
            name: values.name.trim(),
            summary: values.summary?.trim() || null,
            expectedRevision: editedRevision.current,
            productId,
          },
        },
      });
    } catch {
      // Handled by onError
    }
  };

  const unavailable = !queryLoading && Boolean(queryError || data?.feature?.id !== featureId);
  return { loading: queryLoading || mutationLoading, unavailable, form, submit, onCancel };
}
