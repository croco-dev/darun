'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { isVisualTextTooLong } from '@darun/products-domain/visual-text';
import {
  AddProductScreenshotOnNewProductScreenshotFormDocument,
  AddProductScreenshotWithCaptureOnNewProductScreenshotFormDocument,
  GetProductScreenshotsOnDetailSectionDocument,
  type AddProductScreenshotOnNewProductScreenshotFormMutation,
} from '@darun/provider-graphql';
import { notifySavedWithRefresh } from '@darun/ui-admin';
import { useImageUpload } from '@darun/utils-image-upload';
import { useNavigate } from '@darun/utils-router';
import { useForm, UseFormReturnType } from '@mantine/form';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { getReusableCreationUploadUrl, type CompletedCreationUpload } from '../creationUpload';
import { queueProductScreenshotRefresh } from '../queueProductScreenshotRefresh';

gql`
  mutation AddProductScreenshotOnNewProductScreenshotForm($slug: String!, $input: AddProductScreenshotInput!) {
    addProductScreenshot(slug: $slug, input: $input) {
      product {
        id
      }
    }
  }

  mutation AddProductScreenshotWithCaptureOnNewProductScreenshotForm(
    $slug: String!
    $input: AddProductScreenshotInput!
  ) {
    addProductScreenshot(slug: $slug, input: $input) {
      product {
        id
      }
      screenshot {
        id
        capturedOn
      }
    }
  }
`;

const PLATFORM_OPTIONS = ['', 'WEB', 'IOS', 'ANDROID'] as const;
const SCREEN_TYPE_OPTIONS = [
  '',
  'HOME',
  'ONBOARDING',
  'SIGN_UP',
  'SIGN_IN',
  'SEARCH',
  'LIST',
  'DETAIL',
  'CHECKOUT',
  'SETTINGS',
  'OTHER',
] as const;

type FormValues = {
  file?: File;
  imageAlt?: string;
  title?: string;
  platform?: (typeof PLATFORM_OPTIONS)[number];
  screenType?: (typeof SCREEN_TYPE_OPTIONS)[number];
  capturedOn?: string;
  appVersion?: string;
  screenLocale?: string;
};
type NewProductFormProps = {
  productSlug: string;
  children: (props: {
    form: UseFormReturnType<FormValues>;
    loading: boolean;
    isUploading: boolean;
    cancelUpload: () => void;
    submitError: string | null;
  }) => ReactNode;
};

function validateImageAlt(value: string | undefined) {
  return !value?.trim() || isVisualTextTooLong('screenshotImageAlt', value.trim())
    ? '이미지 대체 텍스트(alt)는 1자 이상 100자 이하로 입력해주세요.'
    : null;
}

export function useNewProductScreenshotForm({ productSlug, children }: NewProductFormProps) {
  const navigate = useNavigate();
  const client = useApolloClient();
  const isSubmittingRef = useRef(false);
  const mounted = useRef(true);
  const activeUpload = useRef<AbortController | null>(null);
  const completedUpload = useRef<CompletedCreationUpload | null>(null);
  const registrationRequests = useRef(new Map<string, string>());
  const selectedFile = useRef<File | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeUpload.current?.abort();
      activeUpload.current = null;
    };
  }, []);
  const [isUploading, setIsUploading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    mode: 'uncontrolled',
    onValuesChange: values => {
      if (values.file !== selectedFile.current) {
        selectedFile.current = values.file;
        completedUpload.current = null;
        registrationRequests.current.clear();
        cancelUpload();
      }
    },
    initialValues: {
      file: undefined,
      imageAlt: '',
      title: '',
      platform: '',
      screenType: '',
      capturedOn: '',
      appVersion: '',
      screenLocale: '',
    },
    validate: {
      file: value => (!value ? '이미지를 선택해주세요.' : null),
      imageAlt: validateImageAlt,
      title: value =>
        value && isVisualTextTooLong('screenshotTitle', value.trim()) ? '제목은 100자 이하로 입력해주세요.' : null,
      platform: value => (value && !PLATFORM_OPTIONS.includes(value) ? '지원하지 않는 플랫폼 값입니다.' : null),
      screenType: value => (value && !SCREEN_TYPE_OPTIONS.includes(value) ? '지원하지 않는 화면 유형 값입니다.' : null),
    },
  });
  const { upload } = useImageUpload();

  const mutationOptions = {
    onCompleted: ({ addProductScreenshot }: AddProductScreenshotOnNewProductScreenshotFormMutation) => {
      const productId = addProductScreenshot?.product?.id;
      if (!productId) return;
      const refresh = () =>
        queueProductScreenshotRefresh(
          client,
          productSlug,
          async () => {
            const activeReads = client.refetchQueries({
              include: [GetProductScreenshotsOnDetailSectionDocument],
              onQueryUpdated(query) {
                if (query.variables['slug'] !== productSlug) return false;
                // Replace an active pre-commit read so it cannot publish its older snapshot.
                return query
                  .reobserve({
                    fetchPolicy: 'network-only',
                    nextFetchPolicy: query.options.nextFetchPolicy ?? query.options.fetchPolicy,
                    context: { ...query.options.context, queryDeduplication: false },
                  })
                  .retain();
              },
            });
            if (activeReads.queries.length > 0) await activeReads;
            else {
              await client.query({
                query: GetProductScreenshotsOnDetailSectionDocument,
                variables: { slug: productSlug },
                fetchPolicy: 'network-only',
                context: { queryDeduplication: false },
              });
            }
          },
          productId
        );
      if (!mounted.current) {
        void refresh().catch(() => {});
        return;
      }
      notifySavedWithRefresh(refresh);
      completedUpload.current = null;
      registrationRequests.current.clear();
      form.reset();
      navigate(`/products/${encodeURIComponent(productSlug)}`);
    },
    onError: (error: { message: string }) => {
      if (!mounted.current) return;
      isSubmittingRef.current = false;
      setSubmitError(error.message);
    },
  };
  const [addProductScreenshot, { loading: isAddingWithoutCapture }] = useMutation(
    AddProductScreenshotOnNewProductScreenshotFormDocument,
    mutationOptions
  );
  const [addProductScreenshotWithCapture, { loading: isAddingWithCapture }] = useMutation(
    AddProductScreenshotWithCaptureOnNewProductScreenshotFormDocument,
    { ...mutationOptions, fetchPolicy: 'no-cache' }
  );
  const isAdding = isAddingWithoutCapture || isAddingWithCapture;

  const cancelUpload = useCallback(() => {
    const controller = activeUpload.current;
    if (!controller) return;
    activeUpload.current = null;
    controller.abort();
    isSubmittingRef.current = false;
    setIsUploading(false);
  }, []);
  useEffect(() => {
    completedUpload.current = null;
    registrationRequests.current.clear();
    cancelUpload();
  }, [productSlug, cancelUpload]);

  const submit = async (values: FormValues) => {
    if (!mounted.current || isUploading || isAdding || isSubmittingRef.current) return;
    setSubmitError(null);
    const imageAltError = validateImageAlt(values.imageAlt);
    if (imageAltError) {
      form.setFieldError('imageAlt', imageAltError);
      return;
    }
    if (!values.file || !values.imageAlt?.trim()) {
      setSubmitError('이미지와 설명(alt)을 모두 입력해주세요.');
      return;
    }

    isSubmittingRef.current = true;
    const controller = new AbortController();
    activeUpload.current = controller;
    const folder = `images/screenshots/${productSlug}`;
    let url = getReusableCreationUploadUrl(completedUpload.current, values.file, folder);
    try {
      if (!url) {
        setIsUploading(true);
        url = await upload(folder, values.file, values.file.name, controller.signal);
      }
    } catch {
      if (!mounted.current || activeUpload.current !== controller || controller.signal.aborted) return;
      activeUpload.current = null;
      isSubmittingRef.current = false;
      setIsUploading(false);
      setSubmitError('이미지를 올리지 못했습니다. 「추가」를 다시 눌러 주세요.');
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

    const capturedOn = values.capturedOn?.trim();
    const appVersion = values.appVersion?.trim();
    const screenLocale = values.screenLocale?.trim();
    const input = {
      imageUrl: url,
      imageAlt: values.imageAlt.trim(),
      title: values.title?.trim() || null,
      platform: values.platform || null,
      screenType: values.screenType || null,
      ...(capturedOn && { capturedOn }),
      ...(appVersion && { appVersion }),
      ...(screenLocale && { screenLocale }),
    };
    const submission = JSON.stringify(input);
    const requestId = registrationRequests.current.get(submission) ?? crypto.randomUUID();
    registrationRequests.current.set(submission, requestId);

    try {
      // On older schemas the capture selection fails validation before input coercion can echo capture values.
      const addScreenshot =
        capturedOn || appVersion || screenLocale ? addProductScreenshotWithCapture : addProductScreenshot;
      await addScreenshot({
        context: { screenshotRegistrationId: requestId },
        variables: {
          slug: productSlug,
          input,
        },
      });
    } catch {
      // Handled by onError
    }
  };

  return {
    form,
    children,
    submit,
    cancelUpload,
    isUploading,
    loading: isUploading || isAdding,
    submitError,
  };
}
