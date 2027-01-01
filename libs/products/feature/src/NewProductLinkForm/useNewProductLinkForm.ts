'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { getProductLinkLengthError, isKoreanOnlyLinkUrl, isProductLinkUrl } from '@darun/products-domain/link';
import {
  AddProductLinkOnNewProductLinkFormDocument,
  type ProductLinkRole,
  TempProductBySlugOnProductLinkTableDocument,
} from '@darun/provider-graphql';
import { notifySavedWithRefresh } from '@darun/ui-admin';
import { useNavigate } from '@darun/utils-router';
import { useForm, UseFormReturnType } from '@mantine/form';
import { ReactNode, useRef, useState } from 'react';

gql`
  mutation AddProductLinkOnNewProductLinkForm($slug: String!, $input: AddProductLinkInput!) {
    addProductLink(slug: $slug, input: $input) {
      product {
        id
        links {
          id
          isPrimary
          title
          link
          displayLink
          iconUrl
          role
        }
      }
    }
  }
`;

type FormValues = {
  displayLink?: string;
  iconUrl?: string;
  link?: string;
  title?: string;
  role?: ProductLinkRole | '';
};
type NewProductFormProps = {
  productSlug: string;
  children: (props: {
    form: UseFormReturnType<FormValues>;
    koreanOnlyLink: boolean;
    loading: boolean;
    submitError: string | null;
  }) => ReactNode;
};

export function useNewProductLinkForm({ productSlug, children }: NewProductFormProps) {
  const navigate = useNavigate();
  const client = useApolloClient();
  const isSubmittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [koreanOnlyLink, setKoreanOnlyLink] = useState(false);
  const form = useForm<FormValues>({
    mode: 'uncontrolled',
    onValuesChange: values => setKoreanOnlyLink(isKoreanOnlyLinkUrl(values.link?.trim() ?? '')),
    initialValues: {
      displayLink: '',
      iconUrl: '',
      link: '',
      title: '',
      role: '',
    },
    validate: {
      displayLink: value =>
        !value?.trim() ? '표시 링크를 입력해주세요.' : getProductLinkLengthError('displayLink', value.trim()),
      link: value => {
        if (!value?.trim()) return '링크를 입력해주세요.';
        if (!isProductLinkUrl(value.trim())) return '올바른 URL 형식(http:// 또는 https://)으로 입력해주세요.';
        return getProductLinkLengthError('link', value.trim());
      },
      title: (value, values) =>
        !value?.trim() && !values.role
          ? '이름을 입력하거나 링크 역할을 선택해주세요.'
          : getProductLinkLengthError('title', value?.trim() ?? ''),
      iconUrl: value => (!value ? '아이콘을 선택해주세요.' : null),
    },
  });
  const [addProductLink, { loading }] = useMutation(AddProductLinkOnNewProductLinkFormDocument, {
    onCompleted: ({ addProductLink }) => {
      if (addProductLink?.product?.id) {
        const queries = [...client.getObservableQueries([TempProductBySlugOnProductLinkTableDocument])];
        notifySavedWithRefresh(() => Promise.all(queries.map(query => query.refetch())));
        form.reset();
        navigate(`/products/${encodeURIComponent(productSlug)}`);
      }
    },
    onError: error => {
      isSubmittingRef.current = false;
      setSubmitError(error.message);
    },
  });

  const submit = async (values: FormValues) => {
    const displayLink = values.displayLink?.trim();
    const link = values.link?.trim();
    const title = values.title?.trim() ?? '';
    const iconUrl = values.iconUrl?.trim();
    if (loading || isSubmittingRef.current || !displayLink || !link || (!title && !values.role) || !iconUrl) return;
    if (!isProductLinkUrl(link)) {
      form.setFieldError('link', '올바른 URL 형식(http:// 또는 https://)으로 입력해주세요.');
      return;
    }
    const titleLengthError = getProductLinkLengthError('title', title);
    const linkLengthError = getProductLinkLengthError('link', link);
    const displayLinkLengthError = getProductLinkLengthError('displayLink', displayLink);
    if (titleLengthError || linkLengthError || displayLinkLengthError) {
      form.setFieldError('title', titleLengthError);
      form.setFieldError('link', linkLengthError);
      form.setFieldError('displayLink', displayLinkLengthError);
      return;
    }

    isSubmittingRef.current = true;
    setSubmitError(null);
    try {
      await addProductLink({
        variables: {
          slug: productSlug,
          input: {
            displayLink,
            iconUrl,
            link,
            title,
            ...(values.role ? { role: values.role } : {}),
          },
        },
      });
    } catch {
      // Handled in onError
    }
  };

  return { form, children, submit, koreanOnlyLink, loading, submitError };
}
