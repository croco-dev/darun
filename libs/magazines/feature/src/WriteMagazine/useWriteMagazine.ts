'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation } from '@apollo/client/react';
import { getMagazineLengthErrors } from '@darun/magazines-domain/src/fields/magazineFieldLengths';
import { isValidMagazineSlug, magazineSlugFromTitle } from '@darun/magazines-domain/src/slug/isValidMagazineSlug';
import { CreateMagazineOnWriteMagazineDocument } from '@darun/provider-graphql';
import { useImageUpload } from '@darun/utils-image-upload';
import { useNavigate } from '@darun/utils-router';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useEffect, useRef, useState } from 'react';
import { getMagazineBackgroundFileError } from '../magazineBackgroundFile';

gql`
  mutation CreateMagazineOnWriteMagazine($input: CreateMagazineInput!) {
    createMagazine(input: $input) {
      magazine {
        id
        slug
      }
    }
  }
`;

type BackgroundSelection = { file: File; previewUrl: string };

type FormValues = {
  title: string;
  slug: string;
  summary?: string;
  content?: string;
  backgroundImageUrl?: string;
};

function validateDraft(values: FormValues) {
  const title = values.title.trim();
  const slug = values.slug.trim() || magazineSlugFromTitle(title);
  const errors = getMagazineLengthErrors({ title, slug, summary: values.summary?.trim() });
  if (!title) errors.title = '글 제목을 입력해주세요.';
  if (!isValidMagazineSlug(slug)) {
    errors.slug = '사용할 수 없는 주소입니다. 제목이나 주소를 바꿔 주세요.';
  } else if (/\s/.test(values.slug.trim())) {
    errors.slug = '주소에는 공백(띄어쓰기)을 넣을 수 없습니다.';
  }
  return errors;
}

export function useWriteMagazine() {
  const navigate = useNavigate();
  const submitted = useRef(false);
  const [isSaved, setIsSaved] = useState(false);
  const mounted = useRef(true);
  const activeUpload = useRef<{
    controller: AbortController;
    selection: BackgroundSelection;
  } | null>(null);
  const successfulSelection = useRef<BackgroundSelection | null>(null);
  const [createMagazine, { loading: isCreating }] = useMutation(CreateMagazineOnWriteMagazineDocument, {
    update(cache) {
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'tempAllMagazines' });
    },
  });
  const form = useForm<FormValues>({
    initialValues: {
      title: '',
      slug: '',
      summary: '',
      content: '',
      backgroundImageUrl: '',
    },
    validate: validateDraft,
  });
  const { upload, configurationError } = useImageUpload();
  const [isUploading, setIsUploading] = useState(false);
  const [selection, setSelection] = useState<BackgroundSelection | null>(null);
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeUpload.current?.controller.abort();
      if (activeUpload.current) URL.revokeObjectURL(activeUpload.current.selection.previewUrl);
      if (successfulSelection.current) URL.revokeObjectURL(successfulSelection.current.previewUrl);
      activeUpload.current = null;
      successfulSelection.current = null;
    };
  }, []);

  const handleSubmit = async (values: FormValues) => {
    if (!mounted.current || submitted.current || isCreating || activeUpload.current) return;
    const errors = validateDraft(values);
    if (Object.keys(errors).length) {
      form.setErrors(errors);
      return;
    }

    submitted.current = true;
    setSubmitError(null);
    try {
      const { data } = await createMagazine({
        variables: {
          input: {
            title: values.title.trim(),
            slug: values.slug?.trim() || undefined,
            summary: values.summary?.trim() || '',
            backgroundImageUrl: values.backgroundImageUrl?.trim() || '',
          },
        },
      });
      if (!mounted.current) return;
      const magazine = data?.createMagazine.magazine;
      if (!magazine?.slug) throw new Error('Missing saved draft');
      notifications.show({
        message: '매거진 초안을 저장했습니다. 본문을 작성한 뒤 발행해주세요.',
        color: 'teal',
      });
      setIsSaved(true);
      navigate(`/magazines/edit?slug=${encodeURIComponent(magazine.slug)}`);
    } catch (error) {
      if (!mounted.current) return;
      submitted.current = false;
      if (
        CombinedGraphQLErrors.is(error) &&
        error.errors.some(item => item.extensions?.code === 'magazine/slug-already-exists')
      ) {
        form.setFieldError('slug', '이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.');
        return;
      }
      setSubmitError('매거진을 추가하지 못했습니다. 입력을 확인하고 「추가」를 다시 눌러 주세요.');
    }
  };

  const handleFileDrop = async (files: readonly File[]) => {
    if (!mounted.current || activeUpload.current || isCreating) return;
    const droppedFile = files[0];
    if (!droppedFile) return;

    const fileError = getMagazineBackgroundFileError(droppedFile);
    if (fileError) {
      notifications.show({
        message: fileError,
        color: 'red',
      });
      return;
    }

    if (configurationError) {
      notifications.show({ message: configurationError, color: 'red' });
      return;
    }

    const nextSelection = {
      file: droppedFile,
      previewUrl: URL.createObjectURL(droppedFile),
    };
    setSelection(nextSelection);
    setRetryFile(null);

    const controller = new AbortController();
    const request = { controller, selection: nextSelection };
    activeUpload.current = request;
    setIsUploading(true);
    try {
      const imageUrl = await upload('images/magazines', droppedFile, droppedFile.name, controller.signal);
      if (activeUpload.current !== request || controller.signal.aborted || !mounted.current) return;
      if (!imageUrl) return;
      if (successfulSelection.current) URL.revokeObjectURL(successfulSelection.current.previewUrl);
      successfulSelection.current = nextSelection;
      form.setFieldValue('backgroundImageUrl', imageUrl);
      notifications.show({
        message: '이미지가 업로드되었습니다.',
        color: 'teal',
      });
    } catch {
      if (activeUpload.current !== request || controller.signal.aborted || !mounted.current) return;
      notifications.show({
        message: '이미지 업로드에 실패했습니다.',
        color: 'red',
      });
    } finally {
      if (activeUpload.current === request) {
        if (successfulSelection.current !== nextSelection) {
          URL.revokeObjectURL(nextSelection.previewUrl);
          setRetryFile(droppedFile);
        }
        setSelection(successfulSelection.current);
        activeUpload.current = null;
        setIsUploading(false);
      }
    }
  };

  const handleUploadCancel = () => {
    const request = activeUpload.current;
    if (!request) return;
    activeUpload.current = null;
    request.controller.abort();
    URL.revokeObjectURL(request.selection.previewUrl);
    setRetryFile(request.selection.file);
    setSelection(successfulSelection.current);
    setIsUploading(false);
  };

  const handleFileRemove = () => {
    if (activeUpload.current || isCreating) return;
    if (successfulSelection.current) URL.revokeObjectURL(successfulSelection.current.previewUrl);
    successfulSelection.current = null;
    setSelection(null);
    setRetryFile(null);
    form.setFieldValue('backgroundImageUrl', '');
  };

  return {
    form,
    handleSubmit,
    handleFileDrop,
    handleFileRemove,
    handleUploadCancel,
    file: selection?.file ?? null,
    previewUrl: selection?.previewUrl ?? null,
    retryFile,
    isUploading,
    isSubmitting: isCreating || isUploading,
    isSaved,
    submitError,
  };
}
