'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { getProductInfoLengthError, getProductSlugError } from '@darun/products-domain/info';
import { parseProductOfficialSite } from '@darun/products-domain/link';
import {
  AdminProductsOnProductListTableDocument,
  CreateProductOnNewProductFormDocument,
} from '@darun/provider-graphql';
import { notifySavedWithRefresh } from '@darun/ui-admin';
import { useImageUpload } from '@darun/utils-image-upload';
import { useNavigate } from '@darun/utils-router';
import { useForm, UseFormReturnType } from '@mantine/form';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { getReusableCreationUploadUrl, type CompletedCreationUpload } from '../creationUpload';
import type { useExistingProductCandidates } from '../ExistingProductCandidates';

gql(`
  mutation CreateProductOnNewProductForm($input: CreateProductInput!) {
    createProduct(input: $input) {
      product {
        id
        slug
      }
    }
  }
`);

type FormValues = {
  name?: string;
  officialUrl?: string;
  slug?: string;
  summary?: string;
  file?: File;
};
export type NewProductFormProps = {
  children: (props: {
    form: UseFormReturnType<FormValues>;
    loading: boolean;
    isUploading: boolean;
    cancelUpload: () => void;
    candidates: ReturnType<typeof useExistingProductCandidates>;
    submitError: string | null;
  }) => ReactNode;
};

export function useNewProductForm({ children }: NewProductFormProps) {
  const completedUpload = useRef<CompletedCreationUpload | null>(null);
  const selectedFile = useRef<File | undefined>(undefined);
  const [candidateName, setCandidateName] = useState('');
  const [candidateUrl, setCandidateUrl] = useState('');
  const form = useForm<FormValues>({
    mode: 'uncontrolled',
    onValuesChange: values => {
      setCandidateName(values.name ?? '');
      setCandidateUrl(values.officialUrl ?? '');
      if (values.file !== selectedFile.current) {
        selectedFile.current = values.file;
        completedUpload.current = null;
        cancelUpload();
      }
    },
    initialValues: {
      name: '',
      officialUrl: '',
      slug: '',
      summary: '',
      file: undefined,
    },
    validate: {
      name: value => (!value?.trim() ? '서비스 이름을 입력해주세요.' : getProductInfoLengthError('name', value.trim())),
      officialUrl: value =>
        value?.trim() && !parseProductOfficialSite(value) ? '유효한 공식 사이트 URL을 입력해주세요.' : null,
      slug: value => getProductSlugError(value?.trim()),
      summary: value =>
        !value?.trim() ? '짧은 설명을 입력해주세요.' : getProductInfoLengthError('summary', value.trim()),
      file: value => (!value ? '로고 이미지를 첨부해주세요.' : null),
    },
  });
  const navigate = useNavigate();
  const client = useApolloClient();
  const isSubmittingRef = useRef(false);
  const mounted = useRef(true);
  const activeUpload = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeUpload.current?.abort();
      activeUpload.current = null;
    };
  }, []);
  const { upload } = useImageUpload();
  const [isUploading, setIsUploading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createProduct, { loading: isCreating }] = useMutation(CreateProductOnNewProductFormDocument, {
    onCompleted: ({ createProduct }) => {
      if (mounted.current && createProduct?.product?.slug) {
        const queries = [...client.getObservableQueries([AdminProductsOnProductListTableDocument])];
        notifySavedWithRefresh(() => Promise.all(queries.map(query => query.refetch())));
        completedUpload.current = null;
        form.reset();
        navigate(`/products/${encodeURIComponent(createProduct.product.slug)}`);
      }
    },
    onError: error => {
      if (!mounted.current) return;
      isSubmittingRef.current = false;
      if (
        CombinedGraphQLErrors.is(error) &&
        error.errors.some(item => item.extensions?.code === 'product/slug-already-exists')
      ) {
        form.setFieldError('slug', '이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.');
        return;
      }
      setSubmitError(error.message);
    },
  });

  const cancelUpload = useCallback(() => {
    const controller = activeUpload.current;
    if (!controller) return;
    activeUpload.current = null;
    controller.abort();
    isSubmittingRef.current = false;
    setIsUploading(false);
  }, [setIsUploading]);

  const submit = async (values: FormValues) => {
    if (!mounted.current || isUploading || isCreating || isSubmittingRef.current) return;
    setSubmitError(null);
    const name = values.name?.trim();
    const slug = values.slug?.trim();
    const summary = values.summary?.trim();
    const officialUrl = values.officialUrl?.trim();
    const nameError = getProductInfoLengthError('name', name);
    const summaryError = getProductInfoLengthError('summary', summary);
    const slugError = getProductSlugError(slug);
    const officialUrlError =
      officialUrl && !parseProductOfficialSite(officialUrl) ? '유효한 공식 사이트 URL을 입력해주세요.' : null;
    if (nameError || summaryError || slugError || officialUrlError) {
      form.setErrors({ name: nameError, summary: summaryError, slug: slugError, officialUrl: officialUrlError });
      return;
    }

    if (!name || !slug || !summary || !values.file) {
      setSubmitError('이름, 주소, 요약, 로고 이미지를 모두 입력해주세요.');
      return;
    }

    isSubmittingRef.current = true;
    const controller = new AbortController();
    activeUpload.current = controller;
    const folder = 'images/logos';
    let url = getReusableCreationUploadUrl(completedUpload.current, values.file, folder);
    try {
      if (!url) {
        setIsUploading(true);
        url = await upload(folder, values.file, slug, controller.signal);
      }
    } catch {
      if (!mounted.current || activeUpload.current !== controller || controller.signal.aborted) return;
      activeUpload.current = null;
      isSubmittingRef.current = false;
      setIsUploading(false);
      setSubmitError('로고 이미지를 올리지 못했습니다. 「추가」를 다시 눌러 주세요.');
      return;
    } finally {
      if (mounted.current && activeUpload.current === controller) {
        setIsUploading(false);
      }
    }

    if (!mounted.current || activeUpload.current !== controller || controller.signal.aborted) return;
    activeUpload.current = null;
    if (!url) {
      isSubmittingRef.current = false;
      return;
    }

    completedUpload.current = { file: values.file, folder, url };

    try {
      await createProduct({
        variables: {
          input: {
            name,
            slug,
            summary,
            logoUrl: url,
            ...(officialUrl ? { officialUrl } : {}),
          },
        },
      });
    } catch (error) {
      console.error('mutation failed:', error);
    }
  };

  return {
    form,
    candidateName,
    candidateUrl,
    children,
    submit,
    cancelUpload,
    isUploading,
    loading: isUploading || isCreating,
    submitError,
  };
}
